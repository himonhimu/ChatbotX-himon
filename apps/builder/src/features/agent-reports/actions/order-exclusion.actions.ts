"use server"

import { isSuperAdmin, orderExclusionService } from "@chatbotx.io/business"
import { revalidatePath } from "next/cache"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"
import { authActionClient } from "@/lib/safe-action"
import {
  excludeOrderRequest,
  type OrderExclusionActionResult,
  restoreOrderRequest,
} from "../schema"

type Actor = Parameters<typeof isSuperAdmin>[0]

// The same people who can see an order in a report may exclude or restore it:
// the platform admin (who sees every workspace), or a member of the order's
// workspace with the "View reports" permission.
async function mayManage(user: Actor, workspaceId: string): Promise<boolean> {
  if (isSuperAdmin(user)) {
    return true
  }
  const current = await getCurrentUserAndTargetWorkspace(workspaceId)
  return current
    ? hasWorkspacePermission(
        current.targetWorkspaceMember.permissions,
        "reports",
      )
    : false
}

const revalidateReports = (workspaceId: string) => {
  revalidatePath("/admin/reports")
  revalidatePath(`/space/${workspaceId}/reports`)
}

/** Takes an order out of the orders report, with a note saying why. */
export const excludeOrderAction = authActionClient
  .inputSchema(excludeOrderRequest)
  .action(async ({ ctx, parsedInput }): Promise<OrderExclusionActionResult> => {
    if (!(await mayManage(ctx.user, parsedInput.workspaceId))) {
      return { error: "notAllowed" }
    }
    await orderExclusionService.exclude({
      ...parsedInput,
      excludedBy: ctx.user.name?.trim() || ctx.user.email || null,
    })
    revalidateReports(parsedInput.workspaceId)
    return {}
  })

/** Puts an excluded order back into the orders report. */
export const restoreOrderAction = authActionClient
  .inputSchema(restoreOrderRequest)
  .action(async ({ ctx, parsedInput }): Promise<OrderExclusionActionResult> => {
    if (!(await mayManage(ctx.user, parsedInput.workspaceId))) {
      return { error: "notAllowed" }
    }
    await orderExclusionService.restore(parsedInput)
    revalidateReports(parsedInput.workspaceId)
    return {}
  })
