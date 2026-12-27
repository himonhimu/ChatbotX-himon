"use server"

import { mediaLibraryService } from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { createMessageRepository } from "@chatbotx.io/database/repositories"
import { zodBigintAsString } from "@chatbotx.io/utils"
import z from "zod"
import { workspaceIdrequestParams } from "@/features/common/schema"
import { workspaceActionClient } from "@/lib/safe-action"
import { requireMediaLibraryAccess } from "../lib/access"
import { savedAttachmentName } from "../lib/saved-name"

const SAVABLE_FILE_TYPES = ["image", "audio", "video"]

const saveAttachmentRequest = z.object({
  attachmentId: zodBigintAsString(),
  messageId: zodBigintAsString(),
  messageCreatedAt: z.coerce.date(),
})

/**
 * Saves a chat attachment (an image or a voice message) into the Media
 * Library so it can be sent again later. The attachment is looked up through
 * its message scoped to this workspace — the storage path that gets copied is
 * always the stored one, never anything the client sends.
 */
export const saveAttachmentToMediaLibraryAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(saveAttachmentRequest)
  .action(async ({ bindArgsParsedInputs: [workspaceId], parsedInput }) => {
    await requireMediaLibraryAccess(workspaceId, "add")
    const repository = await createMessageRepository()
    const message = await repository.findById({
      id: parsedInput.messageId,
      createdAt: parsedInput.messageCreatedAt,
      workspaceId,
    })
    const attachment = message?.attachments.find(
      (candidate) => candidate.id === parsedInput.attachmentId,
    )
    if (!(message && attachment)) {
      throw new ChatbotXException("Attachment not found")
    }
    if (!SAVABLE_FILE_TYPES.includes(attachment.fileType)) {
      throw new ChatbotXException("This attachment cannot be saved")
    }

    const file = await mediaLibraryService.saveCopy({
      workspaceId,
      sourcePath: attachment.originPath,
      mimeType: attachment.mimeType,
      size: attachment.size,
      name: savedAttachmentName({
        name: attachment.name,
        fileType: attachment.fileType,
        mimeType: attachment.mimeType,
        messageCreatedAt: message.createdAt,
      }),
    })
    return { id: file.id, name: file.name }
  })
