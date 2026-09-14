import { describe, expect, test } from "vitest"
import { buildInboxCoexistDiagnostic } from "../src/features/coexist/lib/inbox-coexist-diagnostic"
import type { InboxCoexistRunResource } from "../src/features/coexist/schema/query"

const run = (
  overrides: Partial<InboxCoexistRunResource> = {},
): InboxCoexistRunResource => ({
  id: "11693313024049152",
  channel: "messenger",
  status: "running",
  phase: "contacts",
  importedContactCount: 26_918,
  importedMessageCount: 0,
  currentPageNumber: 50,
  currentStep: "phase=contacts page 50 processed",
  currentError: null,
  lastHeartbeatAt: new Date("2026-09-13T12:00:00.000Z"),
  ...overrides,
})

describe("buildInboxCoexistDiagnostic", () => {
  test("formats a copyable stalled-run report", () => {
    expect(buildInboxCoexistDiagnostic(run(), 2, "ChatbotX coexist sync")).toBe(
      [
        "ChatbotX coexist sync",
        "channel: messenger",
        "runId: 11693313024049152",
        "status: running",
        "phase: contacts",
        "contacts: 26918",
        "messages: 0",
        "page: 50",
        "step: phase=contacts page 50 processed",
        "error: none",
        "heartbeat: 2026-09-13T12:00:00.000Z",
        "staleMinutes: 2",
      ].join("\n"),
    )
  })

  test("includes the last recorded error", () => {
    expect(
      buildInboxCoexistDiagnostic(
        run({ currentError: "Facebook rate limit (BUC). Waiting 40s." }),
        3,
        "ChatbotX coexist sync",
      ),
    ).toContain("error: Facebook rate limit (BUC). Waiting 40s.")
  })
})
