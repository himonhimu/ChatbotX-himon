"use client"

import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import { ImageIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { useMediaLibraryData } from "../hooks/use-media-library-data"
import type { ListFilesResponse } from "../schema"
import { MediaLibraryDialog } from "./media-library-dialog"

type MediaFile = ListFilesResponse["data"][number]

type MediaLibraryTriggerProps = {
  workspaceId: string
  onSelect: (file: MediaFile) => void
  // When set, the dialog opens in multi-select mode and "Done" confirms
  // every checked file via `onSelectMultiple` instead of requiring exactly
  // one file via `onSelect`.
  multiple?: boolean
  onSelectMultiple?: (files: MediaFile[]) => void
  // Base storage prefix new uploads made from this trigger are saved under.
  // Defaults to the shared media-library prefix inside MediaLibraryDialog.
  uploadPath?: string
  // The trigger merges its open behavior onto this element instead of
  // wrapping it, so it must not itself be a <button> nested elsewhere.
  children?: React.ReactElement
}

export function MediaLibraryTrigger({
  workspaceId,
  onSelect,
  multiple = false,
  onSelectMultiple,
  uploadPath,
  children,
}: MediaLibraryTriggerProps) {
  const t = useTranslations("mediaLibrary")
  const [open, setOpen] = useState(false)
  const { isPending, loadSection, resetSearch, libraryProps } =
    useMediaLibraryData(workspaceId)

  const handleOpen = () => {
    setOpen(true)
    loadSection("recent", "")
  }

  return (
    <>
      {children ? (
        <ButtonPrimitive onClick={handleOpen} render={children} />
      ) : (
        <Button
          disabled={isPending}
          onClick={handleOpen}
          type="button"
          variant="outline"
        >
          <ImageIcon className="size-4" />
          {t("openMediaLibrary")}
        </Button>
      )}

      <MediaLibraryDialog
        {...libraryProps}
        multiple={multiple}
        onOpenChange={(isOpen) => {
          setOpen(isOpen)
          if (!isOpen) {
            resetSearch()
          }
        }}
        onSelect={(file) => {
          onSelect(file)
          setOpen(false)
        }}
        onSelectMultiple={(selectedFiles) => {
          onSelectMultiple?.(selectedFiles)
          setOpen(false)
        }}
        open={open}
        uploadPath={uploadPath}
      />
    </>
  )
}
