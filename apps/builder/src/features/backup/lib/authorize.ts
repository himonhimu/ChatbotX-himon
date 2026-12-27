import { isSuperAdmin } from "@chatbotx.io/business"
import type { NextRequest } from "next/server"
import { getCurrentUser } from "@/lib/auth/utils"

/**
 * Backups hold every tenant's data, so only the platform operator
 * (`PLATFORM_ADMIN_EMAIL`) may touch them — never a workspace admin.
 */
export async function isBackupOperator(): Promise<boolean> {
  const user = await getCurrentUser()
  return Boolean(user && isSuperAdmin(user))
}

/**
 * Rejects a state-changing request whose `Origin` is another site. The
 * session cookie is the only credential on these routes, so this is the
 * cross-site request forgery guard for them.
 */
export function isSameOriginRequest(request: NextRequest): boolean {
  const origin = request.headers.get("origin")
  if (!origin) {
    return false
  }
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host")
  try {
    return new URL(origin).host === host
  } catch {
    return false
  }
}
