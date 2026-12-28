import { ORDER_PANEL_LIMITS } from "@chatbotx.io/business"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

export const saveOrderPanelSettingsRequest = z.object({
  apiUrl: z.string().trim().max(ORDER_PANEL_LIMITS.apiUrl),
  dbName: z.string().trim().max(ORDER_PANEL_LIMITS.dbName),
})
export type SaveOrderPanelSettingsRequest = z.infer<
  typeof saveOrderPanelSettingsRequest
>

const reportDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/)

// The report range whose latest orders should be checked. The orders are read
// again on the server; nothing about them is taken from the browser.
// Checked a few at a time so the screen can show progress: `offset` is where
// this call starts in the range's latest orders.
export const checkPanelOrdersRequest = z.object({
  from: reportDay,
  to: reportDay,
  offset: z.number().int().min(0).max(1000).default(0),
})
export type CheckPanelOrdersRequest = z.infer<typeof checkPanelOrdersRequest>

// An order number typed in by hand for one order confirmation. An empty number
// removes it again. `from`/`to` are the report range the row was shown in, so
// the server can find the order itself.
export const setPanelOrderNumberRequest = z.object({
  from: reportDay,
  to: reportDay,
  // Omitted on the platform admin report.
  workspaceId: zodBigintAsString().optional(),
  messageId: zodBigintAsString(),
  orderNumber: z
    .string()
    .trim()
    .regex(/^\d{0,12}$/),
})

export type SetPanelOrderNumberResult = {
  error?: "notAllowed" | "notConfigured" | "orderNotFound" | "unknownOrder"
  removed?: boolean
}

export type OrderPanelActionResult = {
  error?: "notAllowed" | "invalid"
  // One batch of a check run: how many of this batch were looked up, how many
  // orders the run covers, and where the next batch starts (null when done).
  checked?: number
  total?: number
  nextOffset?: number | null
}
