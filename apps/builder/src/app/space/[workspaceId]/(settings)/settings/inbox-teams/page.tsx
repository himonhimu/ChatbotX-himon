import { getIdFromParams } from "@chatbotx.io/utils"
import { notFound } from "next/navigation"
import { TeamUsersScreen } from "@/features/team-users/components/team-users-screen"
import { assertCurrentUserCanAccessChatbot } from "@/lib/auth/utils"

// The settings layout already limits this to Super Admins.
export default async function TeamUsersPage(props: {
  params: Promise<{ workspaceId: string }>
}) {
  const workspaceId = getIdFromParams(await props.params, "workspaceId")
  if (!workspaceId) {
    return notFound()
  }

  await assertCurrentUserCanAccessChatbot(workspaceId)
  return <TeamUsersScreen workspaceId={workspaceId} />
}
