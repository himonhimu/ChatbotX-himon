import { describe, expect, it } from "vitest"
import { linkPlacedOrders } from "../src/order-panel/placed"
import type { OrderPanelCheck } from "../src/order-panel/service"

const HOUR = 3_600_000
const DAY = 24 * HOUR
const t0 = Date.parse("2026-12-28T06:00:00Z")
const placed = (orderId: number, at: number) => ({
  orderId,
  at,
  userId: "7",
  total: 1000,
  phone: "01700000001",
})
const check = (patch: Partial<OrderPanelCheck>): OrderPanelCheck => ({
  state: "no_order",
  phones: [],
  orderId: null,
  orderStatus: null,
  orderTotal: null,
  checkedAt: t0,
  ...patch,
})

describe("linkPlacedOrders", () => {
  it("marks a chat's confirmation as placed with the order number", () => {
    const linked = linkPlacedOrders(
      [{ messageId: "m1", conversationId: "c1", at: t0 }],
      { c1: [placed(501, t0 + HOUR)] },
      { m1: check({}) },
    )
    expect(linked.m1).toMatchObject({
      state: "matched",
      orderId: 501,
      orderTotal: 1000,
      placed: true,
    })
  })

  it("works whether the slip was sent before or after placing", () => {
    const linked = linkPlacedOrders(
      [{ messageId: "m1", conversationId: "c1", at: t0 + HOUR }],
      { c1: [placed(501, t0)] },
      {},
    )
    expect(linked.m1.orderId).toBe(501)
  })

  it("gives each order to one confirmation, the nearest in time", () => {
    const linked = linkPlacedOrders(
      [
        { messageId: "old", conversationId: "c1", at: t0 },
        { messageId: "new", conversationId: "c1", at: t0 + DAY },
      ],
      { c1: [placed(502, t0 + DAY + HOUR), placed(501, t0 + HOUR)] },
      {},
    )
    expect(linked.old.orderId).toBe(501)
    expect(linked.new.orderId).toBe(502)
  })

  it("leaves other chats, far-apart orders and hand-entered numbers alone", () => {
    const manual = check({ state: "matched", orderId: 9, manual: true })
    const linked = linkPlacedOrders(
      [
        { messageId: "other", conversationId: "c2", at: t0 },
        { messageId: "late", conversationId: "c1", at: t0 + 10 * DAY },
        { messageId: "hand", conversationId: "c3", at: t0 },
      ],
      { c1: [placed(501, t0)], c3: [placed(503, t0)] },
      { hand: manual },
    )
    expect(linked.other).toBeUndefined()
    expect(linked.late).toBeUndefined()
    expect(linked.hand).toEqual(manual)
  })

  it("keeps the panel's status when the last check found the same order", () => {
    const linked = linkPlacedOrders(
      [{ messageId: "m1", conversationId: "c1", at: t0 }],
      { c1: [placed(501, t0)] },
      {
        m1: check({ state: "partial", orderId: 501, orderStatus: "Delivered" }),
      },
    )
    expect(linked.m1).toMatchObject({
      state: "matched",
      orderStatus: "Delivered",
      placed: true,
    })
  })
})
