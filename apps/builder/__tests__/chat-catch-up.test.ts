import { describe, expect, it } from "vitest"
import { mergeMissedMessages } from "@/features/chat/store/chat-store"

const message = (id: string, minute: number) => ({
  id,
  createdAt: new Date(Date.UTC(2026, 0, 1, 10, minute)),
})

describe("mergeMissedMessages", () => {
  it("puts missed messages in by time and keeps known ones untouched", () => {
    const first = message("1", 0)
    const third = message("3", 2)
    const merged = mergeMissedMessages(
      [first, third],
      [message("4", 3), { ...third, id: "3" }, message("2", 1)],
    )
    expect(merged.map((m) => m.id)).toEqual(["1", "2", "3", "4"])
    expect(merged[0]).toBe(first)
    expect(merged[2]).toBe(third)
  })

  it("returns the same list when nothing was missed", () => {
    const current = [message("1", 0)]
    expect(mergeMissedMessages(current, [message("1", 0)])).toBe(current)
    expect(mergeMissedMessages(current, [])).toBe(current)
  })

  it("reads dates sent as text", () => {
    const merged = mergeMissedMessages(
      [{ id: "b", createdAt: "2026-01-01T10:05:00.000Z" }],
      [{ id: "a", createdAt: "2026-01-01T10:01:00.000Z" }],
    )
    expect(merged.map((m) => m.id)).toEqual(["a", "b"])
  })
})
