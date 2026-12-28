import { describe, expect, it, vi } from "vitest"

vi.mock("@chatbotx.io/filesystem", () => ({ uploader: {} }))
vi.mock("@chatbotx.io/redis", () => ({ distributedLock: {} }))

import {
  normalizeOrderExclusions,
  ORDER_EXCLUSION_NOTE_MAX,
} from "../src/agent-report/exclusions"

describe("normalizeOrderExclusions", () => {
  it("keeps well-formed entries", () => {
    expect(
      normalizeOrderExclusions({
        "11": { note: "Customer declined", excludedAt: 5, excludedBy: "Rina" },
        "12": { note: "Duplicate", excludedAt: 6 },
      }),
    ).toEqual({
      "11": { note: "Customer declined", excludedAt: 5, excludedBy: "Rina" },
      "12": { note: "Duplicate", excludedAt: 6, excludedBy: null },
    })
  })

  it("drops malformed entries and anything that is not an object", () => {
    expect(
      normalizeOrderExclusions({
        a: null,
        b: { note: 5, excludedAt: 1 },
        c: { note: "x", excludedAt: "yesterday" },
      }),
    ).toEqual({})
    expect(normalizeOrderExclusions(null)).toEqual({})
    expect(normalizeOrderExclusions(["x"])).toEqual({})
  })

  it("caps the note length", () => {
    const long = "n".repeat(ORDER_EXCLUSION_NOTE_MAX + 50)
    const result = normalizeOrderExclusions({
      "1": { note: long, excludedAt: 1 },
    })
    expect(result["1"].note).toHaveLength(ORDER_EXCLUSION_NOTE_MAX)
  })
})
