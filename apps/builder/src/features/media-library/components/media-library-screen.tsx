"use client"

import { useEffect } from "react"
import { useMediaLibraryData } from "../hooks/use-media-library-data"
import { MediaLibraryDialog } from "./media-library-dialog"

// The Media Library as a full screen (opened from the left menu) instead of
// the picker dialog: same folders, upload, favourites and bulk actions.
export function MediaLibraryScreen({ workspaceId }: { workspaceId: string }) {
  const { loadSection, libraryProps } = useMediaLibraryData(workspaceId)

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once per workspace; `loadSection` changes identity with every search.
  useEffect(() => {
    loadSection("recent", "")
  }, [workspaceId])

  return <MediaLibraryDialog {...libraryProps} inline />
}
