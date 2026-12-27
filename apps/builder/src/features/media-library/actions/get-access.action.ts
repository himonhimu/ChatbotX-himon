"use server"

import { workspaceIdrequestParams } from "@/features/common/schema"
import { workspaceActionClientAllowExpired } from "@/lib/safe-action"
import { resolveMediaLibraryAccess } from "../lib/access"

// Tells the library which buttons to show. It is a convenience only: every
// write checks the same permission again on the server.
export const getMediaLibraryAccessAction = workspaceActionClientAllowExpired
  .bindArgsSchemas(workspaceIdrequestParams)
  .action(
    async ({ bindArgsParsedInputs: [workspaceId] }) =>
      await resolveMediaLibraryAccess(workspaceId),
  )
