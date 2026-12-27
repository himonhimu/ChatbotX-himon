import { describe, expect, it } from "vitest"
import {
  looksLikeOrderSlip,
  parseOrderTotalFromText,
} from "../src/agent-report/order-amount"

describe("parseOrderTotalFromText", () => {
  it.each([
    ["মোট=1190", 1190],
    ["Total = 1,190", 1190],
    ["মোট=500 পরে মোট=১১৯০", 1190],
    ["=1100+90=1190", 1190],
    ["১০০০+১৩০=১১৩০ টাকা", 1130],
    ["890+1050+750+130= 2820", 2820],
    ["Pp: 999+130", 1129],
    ["1100৳ ডেলিভারি চার্জ=90৳", 1190],
    ["pp: 890", 890],
    ["Pp1200 tk", 1200],
    ["৫ পিস ৯৬৫ টাকা, আগে ছিল ১১৫০ টাকা", 1150],
  ])("reads %s as %d", (text, expected) => {
    expect(parseOrderTotalFromText(text)).toBe(expected)
  })

  it("never reads a phone number or a tiny number as money", () => {
    expect(parseOrderTotalFromText("ফোন 01859333351, ১০ পিস")).toBeNull()
    expect(parseOrderTotalFromText("মোট=20")).toBeNull()
  })
})

describe("looksLikeOrderSlip", () => {
  it("accepts the explicit markers", () => {
    for (const text of [
      "অডার= ২ পিস",
      "Order- 2 pcs",
      "মোট =1190",
      "total=90",
    ]) {
      expect(looksLikeOrderSlip(text)).toBe(true)
    }
  })

  it("accepts a slip with the customer's phone and a price", () => {
    expect(
      looksLikeOrderSlip("১০টি লেগিংস\nনাম রায়হা\nফোন নাম্বার : ০১৭১৫৯৪২৫৮৯\n১১০০টাকা"),
    ).toBe(true)
  })

  it("accepts a slip that opens with Order even without a phone", () => {
    expect(
      looksLikeOrderSlip("Order~ 10 pis\nName: lipi das\nPp: 999+130=1129"),
    ).toBe(true)
  })

  it("rejects a price quote and a phone number on its own", () => {
    expect(looksLikeOrderSlip("৯৯৯+১৩০=১১২৯ ঢাকার বাহিরে")).toBe(false)
    expect(looksLikeOrderSlip("কল করুন 01859333351")).toBe(false)
    expect(looksLikeOrderSlip("আপনার অর্ডার কনফার্ম হয়েছে")).toBe(false)
  })
})
