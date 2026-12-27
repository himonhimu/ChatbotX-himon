import { canManageTeamUsers } from "@chatbotx.io/database/partials"
import { getIdFromParams } from "@chatbotx.io/utils"
import { notFound } from "next/navigation"
import { TeamUsersScreen } from "@/features/team-users/components/team-users-screen"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"

/**
 * Team users outside Settings, for people who are not Super Admins but were
 * given "Create users" or "Edit users". Settings itself stays Super Admin
 * only.
 */
export default async function TeamUsersPage(props: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = getIdFromParams(await props.params, "workspaceId")
  if (!workspaceId) {
    return notFound()
  }

  const current = await getCurrentUserAndTargetWorkspace(workspaceId)
  const permissions = current?.targetWorkspaceMember.permissions
  if (
    !(
      permissions &&
      (canManageTeamUsers(permissions, "create") ||
        canManageTeamUsers(permissions, "update"))
    )
  ) {
    return notFound()
  }

  return (
    <div className="p-4">
      <TeamUsersScreen workspaceId={workspaceId} />
    </div>
  )
}
