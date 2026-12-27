"use server"

import { mediaLibraryService } from "@chatbotx.io/business"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"
import { workspaceIdrequestParams } from "@/features/common/schema"
import { workspaceActionClient } from "@/lib/safe-action"
import { requireMediaLibraryAccess } from "../lib/access"

const renameFileInput = z.object({
  fileId: zodBigintAsString(),
  name: z.string().trim().min(1).max(255),
})

export const renameMediaLibraryFileAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(renameFileInput)
  .action(async ({ bindArgsParsedInputs, parsedInput }) => {
    const [workspaceId] = bindArgsParsedInputs
    await requireMediaLibraryAccess(workspaceId, "update")
    const file = await mediaLibraryService.renameFile({
      workspaceId,
      fileId: parsedInput.fileId,
      name: parsedInput.name,
    })
    return { id: file.id, name: file.name }
  })
