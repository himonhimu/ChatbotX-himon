import { teamUserService } from "@chatbotx.io/business"
import { AdminUsersPanel } from "@/features/admin-users/components/admin-users-panel"
import { getCurrentUser } from "@/lib/auth/utils"

// Gated to the platform admin by the `/admin` layout; the action behind the
// panel checks again on its own.
export default async function AdminUsersPage() {
  const [users, currentUser] = await Promise.all([
    teamUserService.listPlatformLogins(),
    getCurrentUser(),
  ])

  return <AdminUsersPanel currentUserId={currentUser?.id ?? ""} users={users} />
}
