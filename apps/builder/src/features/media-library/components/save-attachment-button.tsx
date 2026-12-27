"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@chatbotx.io/ui/components/ui/tooltip"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { BookmarkCheckIcon, BookmarkPlusIcon, Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useState } from "react"
import { toast } from "sonner"
import type { AttachmentResource } from "@/features/attachments/schema/resource"
import { saveAttachmentToMediaLibraryAction } from "../actions/save-attachment.action"

/**
 * Saves one chat attachment into the Media Library, from where the message
 * box's Media Library button can send it again.
 */
export function SaveAttachmentButton({
  attachment,
  className,
}: {
  attachment: AttachmentResource
  className?: string
}) {
  const t = useTranslations("mediaLibrary")
  const [saved, setSaved] = useState(false)
  const { execute, isExecuting } = useAction(
    saveAttachmentToMediaLibraryAction.bind(
      null,
      String(attachment.workspaceId),
    ),
    {
      onSuccess: () => {
        setSaved(true)
        toast.success(t("savedToLibrary"))
      },
      onError: () => {
        toast.error(t("saveToLibraryFailed"))
      },
    },
  )

  let icon = <BookmarkPlusIcon />
  if (isExecuting) {
    icon = <Loader2Icon className="animate-spin" />
  } else if (saved) {
    icon = <BookmarkCheckIcon />
  }

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            aria-label={t("saveToLibrary")}
            className={cn("size-7 shrink-0 rounded-full", className)}
            disabled={isExecuting || saved}
            onClick={(event) => {
              event.preventDefault()
              event.stopPropagation()
              execute({
                attachmentId: attachment.id,
                messageId: String(attachment.messageId),
                messageCreatedAt: attachment.messageCreatedAt,
              })
            }}
            size="icon"
            type="button"
            variant="secondary"
          >
            {icon}
          </Button>
        }
      />
      <TooltipContent>
        {saved ? t("savedToLibrary") : t("saveToLibrary")}
      </TooltipContent>
    </Tooltip>
  )
}
