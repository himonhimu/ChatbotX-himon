import {
  ORDER_PANEL_LIMITS,
  PANEL_ENDPOINT_KEYS,
  PANEL_USER_LIMITS,
  type PanelDistrict,
  PLACE_ORDER_LIMITS,
  PLACE_ORDER_SOURCES,
  type PlacedPanelOrder,
} from "@chatbotx.io/business"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

export const saveOrderPanelSettingsRequest = z.object({
  baseUrl: z.string().trim().max(ORDER_PANEL_LIMITS.baseUrl),
  // Paths under the main link; an empty one means "use the default".
  endpoints: z
    .partialRecord(
      z.enum(PANEL_ENDPOINT_KEYS),
      z.string().trim().max(ORDER_PANEL_LIMITS.endpoint),
    )
    .default({}),
  dbName: z.string().trim().max(ORDER_PANEL_LIMITS.dbName),
  sendSms: z.boolean().default(false),
  alphaSms: z.boolean().default(false),
  // Team member's user id → their user id in the order panel.
  panelUserIds: z
    .record(
      zodBigintAsString(),
      z.number().int().positive().max(PANEL_USER_LIMITS.id),
    )
    .default({}),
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

// Looks one order confirmation up in the panel again. `from`/`to` are the
// report range the row was shown in, so the server can find the order itself.
export const checkOnePanelOrderRequest = z.object({
  from: reportDay,
  to: reportDay,
  // Omitted on the platform admin report.
  workspaceId: zodBigintAsString().optional(),
  messageId: zodBigintAsString(),
})

export type CheckOnePanelOrderResult = {
  error?: "notAllowed" | "notConfigured" | "unknownOrder"
}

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

// ---- Placing an order from a chat ----

const panelId = z.number().int().positive().max(2_000_000_000)
const money = z.number().min(0).max(PLACE_ORDER_LIMITS.amount)

export const loadOrderFormRequest = z.object({
  conversationId: zodBigintAsString(),
})

export const searchPanelProductsRequest = z.object({
  search: z.string().trim().max(PLACE_ORDER_LIMITS.search),
})

export const panelProductRequest = z.object({ productId: panelId })
export const panelOrderRequest = z.object({ orderId: panelId })
export const customerOrdersRequest = z.object({
  phone: z.string().trim().max(20),
})

export const placePanelOrderRequest = z.object({
  conversationId: zodBigintAsString(),
  name: z.string().trim().min(1).max(PLACE_ORDER_LIMITS.name),
  phone: z.string().trim().min(1).max(20),
  address: z.string().trim().min(1).max(PLACE_ORDER_LIMITS.address),
  districtId: panelId,
  deliveryCharge: money,
  discount: money,
  advance: money,
  note: z.string().trim().max(PLACE_ORDER_LIMITS.note),
  source: z.enum(PLACE_ORDER_SOURCES),
  lines: z
    .array(
      z.object({
        productId: panelId,
        varianceId: z.number().int().min(0).max(2_000_000_000),
        quantity: z.number().int().min(1).max(PLACE_ORDER_LIMITS.quantity),
        unitPrice: money,
      }),
    )
    .min(1)
    .max(PLACE_ORDER_LIMITS.lines),
})
export type PlacePanelOrderRequest = z.infer<typeof placePanelOrderRequest>

export type OrderFormData = {
  configured: boolean
  phones: string[]
  districts: PanelDistrict[]
  // Orders already placed from this chat, newest first.
  placed: PlacedPanelOrder[]
  // What the chat's messages say about the customer; the form starts from it.
  suggestion: {
    name: string
    address: string
    districtId: number | null
    deliveryCharge: number | null
    // What the chat says was ordered, to fill the products from.
    request: string[]
  } | null
}

export type PlacePanelOrderResult = {
  orderId?: number
  // What was marked after the order: the chat's lead stage, and Facebook.
  conversion?: {
    leadStage: boolean
    facebook: "queued" | "skipped" | "failed"
  }
  error?: "notConfigured" | "invalid" | "rejected" | "failed"
  // The panel's own words when it refused the order.
  message?: string
}
