import { describe, expect, it } from "vitest"
import {
  matchPanelOrder,
  parsePanelResponse,
  resolvePanelState,
} from "../src/order-panel/normalize"
import {
  collectOrderPhones,
  extractBdPhones,
  normalizeBdPhone,
} from "../src/order-panel/phones"

const DAY = 86_400_000
const at = Date.parse("2026-12-28T06:00:00Z")

describe("normalizeBdPhone", () => {
  it.each([
    ["+8801608592840", "01608592840"],
    ["8801608592840", "01608592840"],
    ["+88001608592840", "01608592840"],
    ["01608-592840", "01608592840"],
    ["1608592840", "01608592840"],
    ["০১৮৫৮৮২৭৫৮১", "01858827581"],
  ])("normalizes %s", (raw, expected) => {
    expect(normalizeBdPhone(raw)).toBe(expected)
  })

  it.each([
    null,
    "",
    "12345",
    "01208592840",
    "016085928401",
  ])("rejects %s", (raw) => {
    expect(normalizeBdPhone(raw)).toBeNull()
  })
})

describe("extractBdPhones", () => {
  it("finds every number once, in order", () => {
    expect(
      extractBdPhones(
        "Mobile:01858827581 Raozan. alt 01836029305, again 01858827581",
      ),
    ).toEqual(["01858827581", "01836029305"])
  })

  it("ignores digits glued to a longer number and prices", () => {
    expect(extractBdPhones("Pp:1000+130=1130 tk id 9901858827581")).toEqual([])
  })
})

describe("collectOrderPhones", () => {
  it("puts the slip's numbers first, then the contact, then the chat", () => {
    expect(
      collectOrderPhones({
        slipText: "অর্ডার ২ জোড়া নাম্বার 01836029305 Pp:890 টাকা",
        contactPhone: "+8801711111111",
        chatTexts: ["amar number 01922222222", "01836029305"],
      }),
    ).toEqual(["01836029305", "01711111111", "01922222222"])
  })

  it("keeps at most five numbers", () => {
    const chatTexts = [1, 2, 3, 4, 5, 6, 7].map((n) => `0171111111${n}`)
    expect(collectOrderPhones({ slipText: "", chatTexts })).toHaveLength(5)
  })
})

describe("panel matching", () => {
  const order = (overrides: Record<string, unknown> = {}) =>
    parsePanelResponse([
      {
        order_id: 501,
        created_date: "2026-12-28T07:00:00Z",
        customer_phone: "01858827581",
        total_amount: 1130,
        delivery_charge: 130,
        confirmed: 1,
        ...overrides,
      },
    ])

  it("reads a list or a { data } envelope and derives the status", () => {
    expect(order()[0]).toMatchObject({
      orderId: 501,
      totalAmount: 1130,
      deliveryCharge: 130,
      status: "Confirmed",
    })
    expect(parsePanelResponse({ data: [{ order_id: "7" }] })).toHaveLength(1)
    expect(parsePanelResponse(null)).toEqual([])
  })

  it("matches the amount with or without the delivery charge", () => {
    const [panel] = order()
    expect(matchPanelOrder(panel, { amount: 1130, at }).amount).toBe(true)
    expect(matchPanelOrder(panel, { amount: 1000, at }).amount).toBe(true)
    expect(matchPanelOrder(panel, { amount: 1260, at }).amount).toBe(true)
    expect(matchPanelOrder(panel, { amount: 900, at }).amount).toBe(false)
  })

  it("resolves each state", () => {
    const phones = ["01858827581"]
    const chat = { amount: 1130, at }
    expect(resolvePanelState({ phones: [], orders: [] }, chat).state).toBe(
      "no_number",
    )
    expect(resolvePanelState({ phones, orders: [] }, chat).state).toBe(
      "no_order",
    )
    expect(resolvePanelState({ phones, orders: order() }, chat)).toMatchObject({
      state: "matched",
      best: { orderId: 501 },
    })
    expect(
      resolvePanelState({ phones, orders: order() }, { amount: 500, at }).state,
    ).toBe("partial")
    expect(
      resolvePanelState(
        { phones, orders: order() },
        { amount: 500, at: at + 10 * DAY },
      ).state,
    ).toBe("no_match")
  })
})
