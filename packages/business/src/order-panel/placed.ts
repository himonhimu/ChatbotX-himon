import { agentReportRepository } from "@chatbotx.io/database/repositories"
import { distributedLock, distributedStore } from "@chatbotx.io/redis"
import { BaseService } from "../base.service"
import type { OrderPanelCheck } from "./service"

/** An order that was placed in the order panel from a chat. */
export type PlacedPanelOrder = {
  orderId: number
  at: number
  // Who placed it (their user id here).
  userId: string
  // The products' total, without the delivery charge, as the panel counts it.
  total: number
  phone: string
}

const MAX_PER_CONVERSATION = 20
const LOCK_SECONDS = 10
// A slip and the order placed for it belong together when they are this close.
const LINK_WINDOW_MS = 3 * 24 * 60 * 60 * 1000

// Kept without an expiry, like an order number entered by hand: it is a record
// of something a person did, not a result that can be worked out again.
const placedKey = (conversationId: string) =>
  `order-panel:placed:${conversationId}`

const isPlacedOrder = (value: unknown): value is PlacedPanelOrder => {
  const order = value as PlacedPanelOrder | null
  return (
    typeof order === "object" &&
    order !== null &&
    Number.isInteger(order.orderId) &&
    typeof order.at === "number"
  )
}

const readList = (value: unknown): PlacedPanelOrder[] =>
  Array.isArray(value) ? value.filter(isPlacedOrder) : []

/**
 * Gives each order confirmation of a chat the order that was placed for it
 * from that chat: the nearest one in time, each placed order used once. A
 * number entered by hand always stays. When the last panel check already
 * found the same order, its fuller result (with the status) is kept.
 */
export function linkPlacedOrders(
  slips: readonly { messageId: string; conversationId: string; at: number }[],
  placed: Readonly<Record<string, readonly PlacedPanelOrder[]>>,
  checks: Readonly<Record<string, OrderPanelCheck>>,
): Record<string, OrderPanelCheck> {
  const linked: Record<string, OrderPanelCheck> = { ...checks }
  const used = new Set<string>()
  // Oldest slip first, so a re-order the next day gets the later order.
  for (const slip of [...slips].sort((a, b) => a.at - b.at)) {
    if (checks[slip.messageId]?.manual) {
      continue
    }
    let best: PlacedPanelOrder | null = null
    for (const order of placed[slip.conversationId] ?? []) {
      const gap = Math.abs(order.at - slip.at)
      if (
        gap <= LINK_WINDOW_MS &&
        !used.has(`${slip.conversationId}:${order.orderId}`) &&
        (best === null || gap < Math.abs(best.at - slip.at))
      ) {
        best = order
      }
    }
    if (!best) {
      continue
    }
    used.add(`${slip.conversationId}:${best.orderId}`)
    const stored = checks[slip.messageId]
    linked[slip.messageId] =
      stored?.orderId === best.orderId
        ? { ...stored, state: "matched", placed: true }
        : {
            state: "matched",
            phones: best.phone ? [best.phone] : [],
            orderId: best.orderId,
            orderStatus: null,
            orderTotal: best.total,
            checkedAt: best.at,
            placed: true,
          }
  }
  return linked
}

/** The orders placed in the order panel from each chat. */
class PlacedOrderService extends BaseService {
  /** Remembers an order against the chat it was placed from. */
  async record(conversationId: string, order: PlacedPanelOrder): Promise<void> {
    await distributedLock.runExclusive({
      key: `order-panel-placed:${conversationId}`,
      timeoutInSeconds: LOCK_SECONDS,
      fn: async () => {
        const current = readList(
          await distributedStore.get(placedKey(conversationId)),
        )
        const next = [
          order,
          ...current.filter((other) => other.orderId !== order.orderId),
        ].slice(0, MAX_PER_CONVERSATION)
        await distributedStore.put(placedKey(conversationId), next)
      },
    })
  }

  /**
   * A chat's placed orders, newest first. Empty when the chat is not in this
   * workspace.
   */
  async listForConversation(input: {
    workspaceId: string
    conversationId: string
  }): Promise<PlacedPanelOrder[]> {
    const found =
      await agentReportRepository.findConversationContactPhone(input)
    if (!found) {
      return []
    }
    return readList(await distributedStore.get(placedKey(input.conversationId)))
  }

  /**
   * Placed orders per chat, for chats the caller already read under its own
   * scope (the report's rows).
   */
  async listForConversations(
    conversationIds: readonly string[],
  ): Promise<Record<string, PlacedPanelOrder[]>> {
    const ids = [...new Set(conversationIds)]
    if (ids.length === 0) {
      return {}
    }
    const found = await distributedStore.getAll<unknown>(ids.map(placedKey))
    const byConversation: Record<string, PlacedPanelOrder[]> = {}
    for (const id of ids) {
      const orders = readList(found[placedKey(id)])
      if (orders.length > 0) {
        byConversation[id] = orders
      }
    }
    return byConversation
  }
}

export const placedOrderService = new PlacedOrderService()
