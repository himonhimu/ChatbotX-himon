import { describe, expect, test } from "vitest"
import {
  isValidConversationLimit,
  parseSyncSince,
  toCoexistSyncScope,
} from "@/features/channel-connect/lib/coexist-sync-scope"
import {
  COEXIST_SYNC_MAX_CONVERSATIONS,
  coexistSyncScopeSchema,
  setCoexistRequestSchema,
} from "@/features/channel-connect/schema/coexist"

// Local noon, so "today" and "yesterday" are unambiguous in any timezone.
const NOW = new Date(2026, 5, 15, 12, 0, 0)

describe("coexist sync scope — picker helpers", () => {
  test("a conversation limit must be a whole number inside the bounds", () => {
    expect(isValidConversationLimit(50)).toBe(true)
    expect(isValidConversationLimit(1)).toBe(true)
    expect(isValidConversationLimit(COEXIST_SYNC_MAX_CONVERSATIONS)).toBe(true)
    expect(isValidConversationLimit(0)).toBe(false)
    expect(isValidConversationLimit(COEXIST_SYNC_MAX_CONVERSATIONS + 1)).toBe(
      false,
    )
    expect(isValidConversationLimit(2.5)).toBe(false)
    expect(isValidConversationLimit(undefined)).toBe(false)
  })

  test("a sync-from day parses to that local day's start", () => {
    expect(parseSyncSince("2026-06-01", NOW)).toEqual(new Date(2026, 5, 1))
    // Today counts as the past: it starts at 00:00.
    expect(parseSyncSince("2026-06-15", NOW)).toEqual(new Date(2026, 5, 15))
  })

  test("an empty, malformed or future sync-from day is rejected", () => {
    expect(parseSyncSince(undefined, NOW)).toBeNull()
    expect(parseSyncSince("", NOW)).toBeNull()
    expect(parseSyncSince("not-a-date", NOW)).toBeNull()
    expect(parseSyncSince("2026-06-16", NOW)).toBeNull()
  })

  test("the form fields become the scope the connect call sends", () => {
    expect(toCoexistSyncScope({ syncMode: "all" }, NOW)).toEqual({
      mode: "all",
    })
    expect(
      toCoexistSyncScope(
        { syncMode: "recent", syncConversationLimit: 50 },
        NOW,
      ),
    ).toEqual({ mode: "recent", conversationLimit: 50 })
    expect(
      toCoexistSyncScope({ syncMode: "since", syncSince: "2026-06-01" }, NOW),
    ).toEqual({ mode: "since", since: new Date(2026, 5, 1) })
  })

  test("an incomplete scope yields null instead of silently syncing everything", () => {
    expect(
      toCoexistSyncScope({ syncMode: "recent", syncConversationLimit: 0 }, NOW),
    ).toBeNull()
    expect(toCoexistSyncScope({ syncMode: "since" }, NOW)).toBeNull()
  })
})

describe("coexist sync scope — request contract", () => {
  const base = { workspaceId: "w", integrationId: "i", enabled: true }

  test("the scope is optional — an unscoped request stays valid", () => {
    expect(setCoexistRequestSchema.parse(base).syncScope).toBeUndefined()
  })

  test("accepts each mode and coerces an ISO date string", () => {
    expect(coexistSyncScopeSchema.parse({ mode: "all" })).toEqual({
      mode: "all",
    })
    expect(
      coexistSyncScopeSchema.parse({ mode: "recent", conversationLimit: 50 }),
    ).toEqual({ mode: "recent", conversationLimit: 50 })
    expect(
      coexistSyncScopeSchema.parse({
        mode: "since",
        since: "2020-01-01T00:00:00.000Z",
      }),
    ).toEqual({ mode: "since", since: new Date("2020-01-01T00:00:00.000Z") })
  })

  test("rejects an out-of-range limit, a fractional limit and a future date", () => {
    const rejects = (value: unknown) =>
      coexistSyncScopeSchema.safeParse(value).success === false
    expect(rejects({ mode: "recent", conversationLimit: 0 })).toBe(true)
    expect(rejects({ mode: "recent", conversationLimit: 1.5 })).toBe(true)
    expect(
      rejects({
        mode: "recent",
        conversationLimit: COEXIST_SYNC_MAX_CONVERSATIONS + 1,
      }),
    ).toBe(true)
    expect(rejects({ mode: "recent" })).toBe(true)
    expect(
      rejects({ mode: "since", since: new Date(Date.now() + 86_400_000) }),
    ).toBe(true)
  })
})
