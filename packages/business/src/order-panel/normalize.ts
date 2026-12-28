type Raw = Record<string, unknown>

/** One order as the order panel reports it, reduced to what reports use. */
export type PanelOrder = {
  orderId: number
  createdAt: string | null
  customerPhone: string | null
  totalAmount: number
  deliveryCharge: number
  status: string
}

const num = (value: unknown): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}
const str = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null
const flag = (value: unknown): boolean =>
  value === 1 || value === true || value === "1"

const STATUS_FLAGS: readonly [string, string][] = [
  ["is_returned", "Returned"],
  ["declined", "Declined"],
  ["delivered", "Delivered"],
  ["is_hold", "On hold"],
  ["packaging", "Packaging"],
  ["confirmed", "Confirmed"],
  ["pending", "Pending"],
]

/** Panel status from its flags, latest stage first. `status_text` wins when set. */
export function panelOrderStatus(raw: Raw): string {
  const text = str(raw.status_text)
  if (text) {
    return text
  }
  return STATUS_FLAGS.find(([key]) => flag(raw[key]))?.[1] ?? "Unknown"
}

export function toPanelOrder(raw: Raw): PanelOrder | null {
  const orderId = Number(raw.order_id)
  if (!Number.isFinite(orderId)) {
    return null
  }
  return {
    orderId,
    createdAt: str(raw.created_date) ?? str(raw.mndate),
    customerPhone: str(raw.customer_phone),
    totalAmount: num(raw.total_amount),
    deliveryCharge: num(raw.delivery_charge),
    status: panelOrderStatus(raw),
  }
}

/** The panel answers with a list, or `{ data: [...] }` on some versions. */
export function parsePanelResponse(body: unknown): PanelOrder[] {
  const data = (body as Raw | null)?.data
  let list: unknown[] = []
  if (Array.isArray(body)) {
    list = body
  } else if (Array.isArray(data)) {
    list = data
  }
  return list
    .filter((item): item is Raw => typeof item === "object" && item !== null)
    .map(toPanelOrder)
    .filter((order): order is PanelOrder => order !== null)
}

export type PanelMatch = {
  /** Panel total equals the chat amount, with or without delivery charge. */
  amount: boolean
  /** Created within 2 days of the confirmation sent in chat. */
  date: boolean
}

const MATCH_WINDOW_MS = 2 * 86_400_000

export function matchPanelOrder(
  order: PanelOrder,
  chat: { amount: number; at: number },
): PanelMatch {
  const value = Math.round(chat.amount)
  const total = Math.round(order.totalAmount)
  const delivery = Math.round(order.deliveryCharge)
  const amount =
    value > 0 &&
    (total === value ||
      total - delivery === value ||
      total + delivery === value)
  const orderAt = order.createdAt
    ? new Date(order.createdAt).getTime()
    : Number.NaN
  const date =
    Number.isFinite(chat.at) &&
    Number.isFinite(orderAt) &&
    Math.abs(orderAt - chat.at) <= MATCH_WINDOW_MS
  return { amount, date }
}

/** The panel order that best fits: amount and date, then amount, then date. */
export function bestPanelMatch(
  orders: readonly PanelOrder[],
  chat: { amount: number; at: number },
): { order: PanelOrder; match: PanelMatch } | null {
  let best: { order: PanelOrder; match: PanelMatch; score: number } | null =
    null
  for (const order of orders) {
    const match = matchPanelOrder(order, chat)
    const score = (match.amount ? 2 : 0) + (match.date ? 1 : 0)
    if (score > 0 && (!best || score > best.score)) {
      best = { order, match, score }
    }
  }
  return best ? { order: best.order, match: best.match } : null
}

/**
 * Where one order confirmation stands against the panel:
 * - `matched`   amount and date both fit — the order was placed
 * - `partial`   only one of amount or date fits
 * - `no_match`  the number has orders, but none fit
 * - `no_order`  numbers were found, but the panel has no orders on them
 * - `no_number` no Bangladeshi number in the chat
 * - `error`     the panel could not be reached for any number
 */
export const PANEL_STATES = [
  "matched",
  "partial",
  "no_match",
  "no_order",
  "no_number",
  "error",
] as const
export type PanelState = (typeof PANEL_STATES)[number]

export function resolvePanelState(
  input: { phones: readonly string[]; orders: readonly PanelOrder[] },
  chat: { amount: number; at: number },
): { state: Exclude<PanelState, "error">; best: PanelOrder | null } {
  if (input.orders.length === 0) {
    return {
      state: input.phones.length > 0 ? "no_order" : "no_number",
      best: null,
    }
  }
  const best = bestPanelMatch(input.orders, chat)
  if (!best) {
    return { state: "no_match", best: null }
  }
  return {
    state: best.match.amount && best.match.date ? "matched" : "partial",
    best: best.order,
  }
}
