import {
  orderPanelService,
  panelUserService,
  teamUserService,
} from "@chatbotx.io/business"
import { getIdFromParams } from "@chatbotx.io/utils"
import { notFound } from "next/navigation"
import { FlowStoreProvider } from "@/features/flows/provider/flow-store-context"
import { OrderPanelSettingsCard } from "@/features/order-panel/components/order-panel-settings-card"
import { UpdateWorkspaceForm } from "@/features/workspaces/update-workspace-form"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"

export default async function GeneralPage(props: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = getIdFromParams(await props.params, "workspaceId")
  if (!workspaceId) {
    return notFound()
  }

  const userAndWorkspace = await getCurrentUserAndTargetWorkspace(workspaceId)
  if (!userAndWorkspace) {
    return notFound()
  }

  const isWorkspaceSuperAdmin = hasWorkspacePermission(
    userAndWorkspace.targetWorkspaceMember.permissions,
    "superAdmin",
  )
  const [orderPanelSettings, teamUsers, panelUserIds] = isWorkspaceSuperAdmin
    ? await Promise.all([
        orderPanelService.getSettings(workspaceId),
        teamUserService.list({
          workspaceId,
          actorUserId: userAndWorkspace.user.id,
        }),
        panelUserService.list(workspaceId),
      ])
    : [null, [], {}]

  return (
    <FlowStoreProvider workspaceId={workspaceId}>
      <div className="flex flex-col gap-4">
        <UpdateWorkspaceForm
          canManageSupportAccess={
            isWorkspaceSuperAdmin && !userAndWorkspace.isSupportSession
          }
          workspace={userAndWorkspace.targetWorkspace}
        />
        {isWorkspaceSuperAdmin && (
          <OrderPanelSettingsCard
            panelUserIds={panelUserIds}
            settings={orderPanelSettings}
            users={teamUsers.map((user) => ({
              userId: user.userId,
              name: user.name?.trim() || user.email,
            }))}
            workspaceId={workspaceId}
          />
        )}
      </div>
    </FlowStoreProvider>
  )
}
