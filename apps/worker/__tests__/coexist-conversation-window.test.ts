import { describe, expect, it } from "vitest"
import { filterConversationWindow } from "../src/integration/handlers/coexist/conversation-window"

type Item = { id: string; at: string | null }

const at = (minutesAgo: number) =>
  new Date(Date.UTC(2026, 0, 10, 12, 0, 0) - minutesAgo * 60_000).toISOString()

// Newest → oldest, the order Graph returns `/conversations` in.
const page: Item[] = [
  { id: "a", at: at(1) },
  { id: "b", at: at(2) },
  { id: "c", at: at(3) },
  { id: "d", at: at(4) },
]

const run = (
  overrides: Partial<Parameters<typeof filterConversationWindow<Item>>[0]>,
) =>
  filterConversationWindow<Item>({
    items: page,
    getUpdatedAt: (item) => (item.at ? new Date(item.at) : null),
    frontier: null,
    ceiling: null,
    currentOldest: null,
    ...overrides,
  })

describe("filterConversationWindow — remaining (last N conversations)", () => {
  it("takes everything and keeps walking when no cap is given", () => {
    const result = run({})
    expect(result.itemsToProcess.map((item) => item.id)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ])
    expect(result.stopAll).toBe(false)
  })

  it("takes only the newest N, stops the walk, and watermarks the oldest one kept", () => {
    const result = run({ remaining: 2 })
    expect(result.itemsToProcess.map((item) => item.id)).toEqual(["a", "b"])
    expect(result.stopAll).toBe(true)
    expect(result.oldestProcessed?.toISOString()).toBe(at(2))
  })

  it("stops the walk when the cap lands exactly on the page's last item", () => {
    const result = run({ remaining: 4 })
    expect(result.itemsToProcess).toHaveLength(4)
    expect(result.stopAll).toBe(true)
  })

  it("keeps walking when the page has fewer items than the remaining budget", () => {
    const result = run({ remaining: 10 })
    expect(result.itemsToProcess).toHaveLength(4)
    expect(result.stopAll).toBe(false)
  })

  it("takes nothing once the budget is spent and leaves the watermark alone", () => {
    const currentOldest = new Date(at(0))
    const result = run({ remaining: 0, currentOldest })
    expect(result.itemsToProcess).toEqual([])
    expect(result.stopAll).toBe(true)
    expect(result.oldestProcessed).toBe(currentOldest)
  })

  it("does not spend budget on items the frontier already covered or that carry no timestamp", () => {
    const result = run({
      items: [{ id: "x", at: null }, ...page],
      frontier: new Date(at(2)),
      remaining: 2,
    })
    // "a" is newer than the frontier (done by an earlier chunk); "x" has no time.
    expect(result.itemsToProcess.map((item) => item.id)).toEqual(["b", "c"])
    expect(result.stopAll).toBe(true)
  })

  it("still stops at the ceiling before the cap is reached", () => {
    const result = run({ ceiling: new Date(at(2)), remaining: 3 })
    expect(result.itemsToProcess.map((item) => item.id)).toEqual(["a"])
    expect(result.stopAll).toBe(true)
  })
})
