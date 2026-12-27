import { describe, expect, test } from "vitest"
import {
  resolveInboxLogoUrl,
  selectInboxLabels,
} from "@/features/conversations/utils/inbox-labels"

describe("resolveInboxLogoUrl", () => {
  test("gives a Messenger inbox its Page picture", () => {
    expect(resolveInboxLogoUrl("messenger", "123")).toBe(
      "https://graph.facebook.com/123/picture?type=small",
    )
  })

  test("has no logo off Messenger, without an id, or for a non-numeric id", () => {
    expect(resolveInboxLogoUrl("whatsapp", "555")).toBeNull()
    expect(resolveInboxLogoUrl("messenger", null)).toBeNull()
    expect(resolveInboxLogoUrl("messenger", "a/../b")).toBeNull()
  })
})

describe("selectInboxLabels", () => {
  test("carries each inbox's name and logo", () => {
    expect(
      selectInboxLabels([
        { inbox: { name: "NextKids" }, inboxLogoUrl: "https://x/logo" },
        { inbox: { name: "Shop" } },
      ]),
    ).toEqual([
      { name: "NextKids", logoUrl: "https://x/logo" },
      { name: "Shop", logoUrl: null },
    ])
  })

  test("lists each inbox once", () => {
    const row = { inbox: { name: "NextKids" }, inboxLogoUrl: "https://x/logo" }
    expect(selectInboxLabels([row, row])).toHaveLength(1)
  })

  test("skips contact inboxes that arrive without their inbox", () => {
    expect(selectInboxLabels([{}, { inbox: null }])).toEqual([])
    expect(selectInboxLabels(undefined)).toEqual([])
  })
})
