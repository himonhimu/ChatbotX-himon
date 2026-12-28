import { describe, expect, it } from "vitest"
import { orderPurchaseValue } from "../src/order-panel/catalog"
import { orderPurchaseSourceKey } from "../src/order-panel/converted"

describe("orderPurchaseValue", () => {
  it("reports the products after discount as a plain decimal", () => {
    expect(orderPurchaseValue({ productsTotal: 1250, discount: 50 })).toBe(
      "1200",
    )
    expect(orderPurchaseValue({ productsTotal: 99.999, discount: 0 })).toBe(
      "100",
    )
    expect(orderPurchaseValue({ productsTotal: 10.5, discount: 0.25 })).toBe(
      "10.25",
    )
  })

  it("ignores a negative discount", () => {
    expect(orderPurchaseValue({ productsTotal: 500, discount: -20 })).toBe(
      "500",
    )
  })

  it("has nothing to report when the discount covers the products", () => {
    expect(orderPurchaseValue({ productsTotal: 300, discount: 300 })).toBeNull()
    expect(orderPurchaseValue({ productsTotal: 0, discount: 0 })).toBeNull()
    expect(
      orderPurchaseValue({ productsTotal: Number.NaN, discount: 0 }),
    ).toBeNull()
  })
})

describe("orderPurchaseSourceKey", () => {
  const base = { contactInboxId: "77", orderId: 9001, utcDay: "2026-01-05" }

  it("keys Messenger and Instagram purchases by order", () => {
    expect(orderPurchaseSourceKey({ ...base, channel: "messenger" })).toBe(
      "orderPanel:77:9001",
    )
    expect(
      orderPurchaseSourceKey({ ...base, channel: "instagram", orderId: 9002 }),
    ).toBe("orderPanel:77:9002")
  })

  it("keys WhatsApp purchases by day, so a second order is not re-sent", () => {
    expect(orderPurchaseSourceKey({ ...base, channel: "whatsapp" })).toBe(
      "orderPanel:77:2026-01-05",
    )
    expect(
      orderPurchaseSourceKey({ ...base, channel: "whatsapp", orderId: 9002 }),
    ).toBe("orderPanel:77:2026-01-05")
  })
})
