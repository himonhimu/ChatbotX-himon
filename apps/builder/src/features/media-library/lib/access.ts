import "server-only"

import { ChatbotXException } from "@chatbotx.io/business/errors"
import {
  canUseMediaLibrary,
  type MediaLibraryAction,
  mediaLibraryActions,
} from "@chatbotx.io/database/partials"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"

export type MediaLibraryAccess = Record<MediaLibraryAction, boolean>

/** What the signed-in member may do in this workspace's Media Library. */
export async function resolveMediaLibraryAccess(
  workspaceId: string,
): Promise<MediaLibraryAccess> {
  const current = await getCurrentUserAndTargetWorkspace(workspaceId)
  const permissions = current?.targetWorkspaceMember.permissions
  return Object.fromEntries(
    mediaLibraryActions.map((action) => [
      action,
      canUseMediaLibrary(permissions, action),
    ]),
  ) as MediaLibraryAccess
}

/**
 * The single gate every Media Library write goes through — server actions and
 * the private API alike — so the two can never disagree.
 */
export async function requireMediaLibraryAccess(
  workspaceId: string,
  action: MediaLibraryAction,
): Promise<void> {
  const access = await resolveMediaLibraryAccess(workspaceId)
  if (!access[action]) {
    throw new ChatbotXException(
      "You do not have permission to do this in the Media Library",
      "mediaLibraryForbidden",
      403,
    )
  }
}
