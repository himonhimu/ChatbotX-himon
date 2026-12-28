import {
  agentReportService,
  panelUserService,
  quotaEnforcementService,
  teamUserService,
  workspaceService,
} from "@chatbotx.io/business"
import { canManageTeamUsers } from "@chatbotx.io/database/partials"
import { notFound } from "next/navigation"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"
import { TeamUsersPanel } from "./team-users-panel"

/**
 * The Team users list for whoever is signed in. Shared by Settings → Team
 * users (Super Admins) and the standalone Team users page (people who were
 * given "Create users" / "Edit users"); each route does its own gating first.
 */
export async function TeamUsersScreen({
  workspaceId,
}: {
  workspaceId: string
}) {
  const current = await getCurrentUserAndTargetWorkspace(workspaceId)
  if (!current) {
    return notFound()
  }
  const actorPermissions = current.targetWorkspaceMember.permissions

  const [users, liveUserIds, panelUserIds, workspace] = await Promise.all([
    teamUserService.list({ workspaceId, actorUserId: current.user.id }),
    agentReportService.listWorkingUserIds({ workspaceId }),
    panelUserService.list(workspaceId),
    workspaceService.findById({ id: workspaceId }),
  ])
  const atLimit = await quotaEnforcementService.hasReachedLimit({
    userId: workspace.ownerId,
    metric: "teamMembers",
  })

  return (
    <TeamUsersPanel
      actorPermissions={actorPermissions}
      atLimit={atLimit}
      canCreate={canManageTeamUsers(actorPermissions, "create")}
      canUpdate={canManageTeamUsers(actorPermissions, "update")}
      currentUserId={current.user.id}
      liveUserIds={liveUserIds}
      panelUserIds={panelUserIds}
      users={users}
      workspaceId={workspaceId}
    />
  )
}
