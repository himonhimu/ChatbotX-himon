import "server-only"

import { ChatbotXException } from "@chatbotx.io/business/errors"
import { canSyncHistory } from "@chatbotx.io/database/partials"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"

/** Whether the signed-in member may start or resume a history sync here. */
export async function resolveSyncHistoryAccess(
  workspaceId: string,
): Promise<boolean> {
  const current = await getCurrentUserAndTargetWorkspace(workspaceId)
  return canSyncHistory(current?.targetWorkspaceMember.permissions)
}

/** The single gate every "start / resume a history sync" call goes through. */
export async function requireSyncHistoryAccess(
  workspaceId: string,
): Promise<void> {
  if (!(await resolveSyncHistoryAccess(workspaceId))) {
    throw new ChatbotXException(
      "You do not have permission to sync history",
      "syncHistoryForbidden",
      403,
    )
  }
}
