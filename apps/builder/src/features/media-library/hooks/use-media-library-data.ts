"use client"

import { useCallback, useRef, useState, useTransition } from "react"
import { client } from "@/lib/orpc/orpc"
import { getMediaLibraryAccessAction } from "../actions/get-access.action"
import type { MediaLibraryDialogProps } from "../components/media-library-dialog"
import type { ListFilesResponse, ListFoldersResponse } from "../schema"

type MediaSection = "recent" | "favourite" | { folderId: string }
type MediaLibraryAccess = NonNullable<MediaLibraryDialogProps["access"]>

const NO_ACCESS: MediaLibraryAccess = {
  add: false,
  update: false,
  delete: false,
}

type MediaLibraryData = {
  isPending: boolean
  loadSection: (section: MediaSection, search?: string) => void
  resetSearch: () => void
  // Everything the library view needs to list, page, search and keep its
  // folders/files in step with create, move, rename and delete.
  libraryProps: Pick<
    MediaLibraryDialogProps,
    | "files"
    | "folders"
    | "hasMoreFiles"
    | "isLoading"
    | "isLoadingMoreFiles"
    | "onFavouriteToggled"
    | "onFileCreated"
    | "onFileDeleted"
    | "onFileRenamed"
    | "onFilesMoved"
    | "onFolderCreated"
    | "onFolderDeleted"
    | "onFolderRenamed"
    | "onLoadMore"
    | "onSearch"
    | "onSectionChange"
    | "searchQuery"
    | "workspaceId"
    | "access"
  >
}

// Loads and tracks one workspace's media library. Shared by the picker
// dialog trigger and the standalone Media Library screen.
export function useMediaLibraryData(workspaceId: string): MediaLibraryData {
  const [isPending, startTransition] = useTransition()
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [folders, setFolders] = useState<ListFoldersResponse["data"]>([])
  const [files, setFiles] = useState<ListFilesResponse["data"]>([])
  const [searchQuery, setSearchQuery] = useState("")
  const [hasMoreFiles, setHasMoreFiles] = useState(false)
  // Until the answer arrives nothing that writes is offered.
  const [access, setAccess] = useState<MediaLibraryAccess>(NO_ACCESS)
  const accessLoadedRef = useRef(false)
  const sectionRef = useRef<MediaSection>("recent")
  const pageRef = useRef(1)
  const loadMoreInFlightRef = useRef(false)

  const fetchFilesPage = useCallback(
    (section: MediaSection, search: string, page: number) => {
      let filterValue: "recent" | "favourite" | undefined
      if (section === "recent") {
        filterValue = "recent"
      } else if (section === "favourite") {
        filterValue = "favourite"
      }
      const folderIdValue =
        typeof section === "object" ? section.folderId : undefined

      return client.mediaLibraryAPI.listMediaLibraryFiles({
        workspaceId,
        filter: filterValue,
        folderId: folderIdValue,
        page,
        search,
      })
    },
    [workspaceId],
  )

  const loadSection = useCallback(
    (section: MediaSection, search?: string) => {
      sectionRef.current = section
      pageRef.current = 1
      const effectiveSearch = search ?? searchQuery
      if (!accessLoadedRef.current) {
        accessLoadedRef.current = true
        getMediaLibraryAccessAction
          .bind(null, workspaceId)()
          .then((result) => setAccess(result?.data ?? NO_ACCESS))
          .catch(() => {
            accessLoadedRef.current = false
          })
      }
      startTransition(async () => {
        const [foldersData, filesData] = await Promise.all([
          client.mediaLibraryAPI.listMediaLibraryFolders({ workspaceId }),
          fetchFilesPage(section, effectiveSearch, 1),
        ])
        setFolders(foldersData.data)
        setFiles(filesData.data)
        setHasMoreFiles(pageRef.current < filesData.pageCount)
      })
    },
    [fetchFilesPage, searchQuery, workspaceId],
  )

  const loadMoreFiles = useCallback(() => {
    if (loadMoreInFlightRef.current || !hasMoreFiles) {
      return
    }
    loadMoreInFlightRef.current = true
    setIsLoadingMore(true)
    const nextPage = pageRef.current + 1

    fetchFilesPage(sectionRef.current, searchQuery, nextPage)
      .then((filesData) => {
        pageRef.current = nextPage
        setFiles((current) => [...current, ...filesData.data])
        setHasMoreFiles(nextPage < filesData.pageCount)
      })
      .finally(() => {
        loadMoreInFlightRef.current = false
        setIsLoadingMore(false)
      })
  }, [fetchFilesPage, hasMoreFiles, searchQuery])

  const handleSearch = useCallback(
    (query: string) => {
      setSearchQuery(query)
      loadSection(sectionRef.current, query)
    },
    [loadSection],
  )

  const resetSearch = useCallback(() => setSearchQuery(""), [])

  return {
    isPending,
    loadSection,
    resetSearch,
    libraryProps: {
      access,
      files,
      folders,
      hasMoreFiles,
      isLoading: isPending,
      isLoadingMoreFiles: isLoadingMore,
      searchQuery,
      workspaceId,
      onLoadMore: loadMoreFiles,
      onSearch: handleSearch,
      onSectionChange: (section) => loadSection(section),
      onFavouriteToggled: (fileId, isFavourite) =>
        setFiles((current) => {
          const updated = current.map((f) =>
            f.id === fileId ? { ...f, isFavourite } : f,
          )
          if (sectionRef.current === "favourite" && !isFavourite) {
            return updated.filter((f) => f.id !== fileId)
          }
          return updated
        }),
      onFileCreated: (file) => {
        setFiles((current) => [file, ...current])
        if (file.folderId) {
          setFolders((current) =>
            current.map((f) =>
              f.id === file.folderId ? { ...f, fileCount: f.fileCount + 1 } : f,
            ),
          )
        }
      },
      onFileDeleted: (fileId) => {
        const deleted = files.find((f) => f.id === fileId)
        setFiles((current) => current.filter((f) => f.id !== fileId))
        if (deleted?.folderId) {
          setFolders((current) =>
            current.map((f) =>
              f.id === deleted.folderId
                ? { ...f, fileCount: Math.max(0, f.fileCount - 1) }
                : f,
            ),
          )
        }
      },
      onFilesMoved: (fileIds, folderId) => {
        const idSet = new Set(fileIds)
        const movedFiles = files.filter((f) => idSet.has(f.id))

        setFiles((current) => {
          const updated = current.map((f) =>
            idSet.has(f.id) ? { ...f, folderId } : f,
          )
          const currentSection = sectionRef.current
          if (
            typeof currentSection === "object" &&
            currentSection.folderId !== folderId
          ) {
            return updated.filter((f) => !idSet.has(f.id))
          }
          return updated
        })

        setFolders((current) =>
          current.map((f) => {
            const movedOutCount = movedFiles.filter(
              (file) => file.folderId === f.id,
            ).length
            const movedInCount = f.id === folderId ? movedFiles.length : 0
            if (movedOutCount === 0 && movedInCount === 0) {
              return f
            }
            return {
              ...f,
              fileCount: Math.max(
                0,
                f.fileCount - movedOutCount + movedInCount,
              ),
            }
          }),
        )
      },
      onFolderCreated: (folder) =>
        setFolders((current) =>
          [...current, folder].sort((a, b) => a.name.localeCompare(b.name)),
        ),
      onFolderDeleted: (folderId) => {
        setFolders((current) => current.filter((f) => f.id !== folderId))
        setFiles((current) => current.filter((f) => f.folderId !== folderId))
      },
      onFileRenamed: (fileId, name) =>
        setFiles((current) =>
          current.map((f) => (f.id === fileId ? { ...f, name } : f)),
        ),
      onFolderRenamed: (folderId, name) =>
        setFolders((current) =>
          current
            .map((f) => (f.id === folderId ? { ...f, name } : f))
            .sort((a, b) => a.name.localeCompare(b.name)),
        ),
    },
  }
}
