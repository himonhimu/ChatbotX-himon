"use server"

import {
  agentReportService,
  isSuperAdmin,
  orderPanelService,
  panelUserService,
  teamUserService,
} from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { revalidatePath } from "next/cache"
import { workspaceIdrequestParams } from "@/features/common/schema"
import { hasWorkspacePermission } from "@/lib/auth/permission-routes"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"
import {
  authActionClient,
  superAdminActionClient,
  workspaceActionClient,
} from "@/lib/safe-action"
import { getUserTimezone } from "@/lib/timezone"
import {
  type CheckOnePanelOrderResult,
  type CheckPanelOrdersRequest,
  checkOnePanelOrderRequest,
  checkPanelOrdersRequest,
  type OrderPanelActionResult,
  type SetPanelOrderNumberResult,
  saveOrderPanelSettingsRequest,
  setPanelOrderNumberRequest,
} from "../schema"

/** Saves a workspace's order panel link and database name. Super Admin only. */
export const saveOrderPanelSettingsAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(saveOrderPanelSettingsRequest)
  .action(
    async ({
      ctx,
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<OrderPanelActionResult> => {
      if (
        !hasWorkspacePermission(ctx.workspaceMemberPermissions, "superAdmin")
      ) {
        return { error: "notAllowed" }
      }
      try {
        const { panelUserIds, ...settings } = parsedInput
        await orderPanelService.saveSettings(workspaceId, settings)
        // Only this workspace's own members can be given a panel user; an
        // emptied box removes that person's id.
        const members = await teamUserService.list({
          workspaceId,
          actorUserId: ctx.user.id,
        })
        await panelUserService.setMany(
          workspaceId,
          Object.fromEntries(
            members.map((member) => [
              member.userId,
              panelUserIds[member.userId] ?? null,
            ]),
          ),
        )
      } catch (error) {
        if (error instanceof ChatbotXException) {
          return { error: "invalid" }
        }
        throw error
      }
      revalidatePath(`/space/${workspaceId}/settings/general`)
      revalidatePath(`/space/${workspaceId}/team-users`)
      revalidatePath(`/space/${workspaceId}/settings/inbox-teams`)
      revalidatePath(`/space/${workspaceId}/reports`)
      return {}
    },
  )

// How many orders one call looks up; the screen calls again for the rest.
const BATCH_SIZE = 10

// Reads the range's latest orders again and looks one batch of them up in the
// panel.
async function checkRange(
  { offset, ...range }: CheckPanelOrdersRequest,
  workspaceId?: string,
): Promise<OrderPanelActionResult> {
  const timezone = await getUserTimezone()
  const report = await agentReportService.getOrders({
    ...range,
    timezone,
    workspaceId,
  })
  const total = report.recent.length
  const batch = report.recent.slice(offset, offset + BATCH_SIZE)
  const { checked } = await orderPanelService.checkOrders(batch)
  const end = offset + batch.length
  return { checked, total, nextOffset: end < total ? end : null }
}

/** Checks one workspace's latest orders. Needs the "View reports" permission. */
export const checkWorkspacePanelOrdersAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(checkPanelOrdersRequest)
  .action(
    async ({
      ctx,
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<OrderPanelActionResult> => {
      if (!hasWorkspacePermission(ctx.workspaceMemberPermissions, "reports")) {
        return { error: "notAllowed" }
      }
      const result = await checkRange(parsedInput, workspaceId)
      revalidatePath(`/space/${workspaceId}/reports`)
      return result
    },
  )

/** Checks the latest orders of every workspace. Platform admin only. */
export const checkAllPanelOrdersAction = superAdminActionClient
  .inputSchema(checkPanelOrdersRequest)
  .action(async ({ parsedInput }): Promise<OrderPanelActionResult> => {
    const result = await checkRange(parsedInput)
    revalidatePath("/admin/reports")
    return result
  })

// The platform admin may act on any workspace's report; anyone else needs
// "View reports" in the workspace they name.
async function mayUseReport(
  user: Parameters<typeof isSuperAdmin>[0],
  workspaceId: string | undefined,
): Promise<boolean> {
  if (isSuperAdmin(user)) {
    return true
  }
  const current = workspaceId
    ? await getCurrentUserAndTargetWorkspace(workspaceId)
    : null
  return current
    ? hasWorkspacePermission(
        current.targetWorkspaceMember.permissions,
        "reports",
      )
    : false
}

/**
 * Looks one order confirmation up in the panel again, e.g. after the order
 * was typed into the panel. Same access rule as the order number action.
 */
export const checkOnePanelOrderAction = authActionClient
  .inputSchema(checkOnePanelOrderRequest)
  .action(async ({ ctx, parsedInput }): Promise<CheckOnePanelOrderResult> => {
    const { workspaceId, messageId, from, to } = parsedInput
    if (!(await mayUseReport(ctx.user, workspaceId))) {
      return { error: "notAllowed" }
    }
    // Read again on the server, scoped the same way the report was, so a
    // message id from another workspace is never accepted.
    const report = await agentReportService.getOrders({
      from,
      to,
      timezone: await getUserTimezone(),
      workspaceId,
    })
    const order = report.recent.find((row) => row.messageId === messageId)
    if (!order) {
      return { error: "unknownOrder" }
    }
    const { checked } = await orderPanelService.checkOrders([order])
    if (checked === 0) {
      return { error: "notConfigured" }
    }
    revalidatePath("/admin/reports")
    revalidatePath(`/space/${order.workspaceId}/reports`)
    return {}
  })

const ORDER_NUMBER_ERRORS = {
  orderPanelNotConfigured: "notConfigured",
  orderPanelOrderNotFound: "orderNotFound",
} as const

/**
 * Saves (or, with an empty number, removes) an order number a person found in
 * the panel for one order confirmation. The platform admin may do it for any
 * workspace; anyone else needs "View reports" in the workspace they name, and
 * the order is looked for in that workspace only.
 */
export const setPanelOrderNumberAction = authActionClient
  .inputSchema(setPanelOrderNumberRequest)
  .action(async ({ ctx, parsedInput }): Promise<SetPanelOrderNumberResult> => {
    const { workspaceId, messageId, orderNumber, from, to } = parsedInput
    if (!(await mayUseReport(ctx.user, workspaceId))) {
      return { error: "notAllowed" }
    }

    // The order is read again on the server, scoped the same way the report
    // was, so a message id from another workspace is never accepted.
    const report = await agentReportService.getOrders({
      from,
      to,
      timezone: await getUserTimezone(),
      workspaceId,
    })
    const order = report.recent.find((row) => row.messageId === messageId)
    if (!order) {
      return { error: "unknownOrder" }
    }

    const revalidate = () => {
      revalidatePath("/admin/reports")
      revalidatePath(`/space/${order.workspaceId}/reports`)
    }
    if (!orderNumber) {
      await orderPanelService.clearCheck(messageId)
      revalidate()
      return { removed: true }
    }
    try {
      await orderPanelService.matchByOrderNumber({
        workspaceId: order.workspaceId,
        messageId,
        orderId: Number(orderNumber),
        phones: order.phones,
      })
    } catch (error) {
      const code =
        error instanceof ChatbotXException
          ? ORDER_NUMBER_ERRORS[error.code as keyof typeof ORDER_NUMBER_ERRORS]
          : undefined
      if (code) {
        return { error: code }
      }
      throw error
    }
    revalidate()
    return {}
  })
