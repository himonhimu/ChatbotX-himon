import type { CoexistLiveInboxRunRow } from "@chatbotx.io/database/repositories"
import { describe, expect, test } from "vitest"
import {
  deriveInboxCoexistPhase,
  isInboxCoexistHeartbeatStale,
  parseCoexistPageNumber,
  toInboxCoexistProgress,
} from "../src/coexist/inbox-progress"

const row = (
  overrides: Partial<CoexistLiveInboxRunRow> = {},
): CoexistLiveInboxRunRow => ({
  id: "run-1",
  channel: "messenger",
  status: "running",
  currentStep: null,
  currentError: null,
  currentPageNumber: 0,
  importedContactCount: 0,
  importedMessageCount: 0,
  messengerSyncPhase: "contacts",
  lastHeartbeatAt: null,
  ...overrides,
})

describe("parseCoexistPageNumber", () => {
  test("prefers currentPageNumber when it is greater than zero", () => {
    expect(
      parseCoexistPageNumber(
        row({ currentPageNumber: 4, currentStep: "phase=contacts page 13" }),
      ),
    ).toBe(4)
  })

  test("parses the page from currentStep when the column is zero", () => {
    expect(
      parseCoexistPageNumber(
        row({
          currentPageNumber: 0,
          currentStep: "phase=contacts page 13 processed",
        }),
      ),
    ).toBe(13)
  })

  test("returns null when neither source has a page", () => {
    expect(parseCoexistPageNumber(row({ currentStep: "done" }))).toBeNull()
  })
})

describe("deriveInboxCoexistPhase", () => {
  test("maps WhatsApp waiting status to waiting", () => {
    expect(
      deriveInboxCoexistPhase(
        row({ channel: "whatsapp", status: "waiting", currentStep: null }),
      ),
    ).toBe("waiting")
  })

  test("maps Messenger contacts phase to contacts", () => {
    expect(
      deriveInboxCoexistPhase(
        row({
          currentStep: "phase=contacts page 13 processed",
          messengerSyncPhase: "contacts",
        }),
      ),
    ).toBe("contacts")
  })

  test("maps Messenger messages phase to messages", () => {
    expect(
      deriveInboxCoexistPhase(
        row({
          currentStep: "phase=messages page 1 processed",
          messengerSyncPhase: "messages",
        }),
      ),
    ).toBe("messages")
  })

  test("maps an unstarted Messenger run to starting", () => {
    expect(
      deriveInboxCoexistPhase(row({ status: "init", currentStep: null })),
    ).toBe("starting")
  })

  test("maps Instagram in-progress pages to messages", () => {
    expect(
      deriveInboxCoexistPhase(
        row({
          channel: "instagram",
          currentStep: "instagram page 2 processed",
        }),
      ),
    ).toBe("messages")
  })
})

describe("isInboxCoexistHeartbeatStale", () => {
  test("treats a missing heartbeat as stale", () => {
    expect(isInboxCoexistHeartbeatStale(null)).toBe(true)
  })

  test("coerces an ISO heartbeat string", () => {
    expect(
      isInboxCoexistHeartbeatStale(
        "2026-09-13T12:00:00.000Z",
        new Date("2026-09-13T12:03:00.000Z"),
      ),
    ).toBe(true)
  })

  test("treats a heartbeat older than two minutes as stale", () => {
    expect(
      isInboxCoexistHeartbeatStale(
        new Date("2026-09-13T12:00:00.000Z"),
        new Date("2026-09-13T12:03:00.000Z"),
      ),
    ).toBe(true)
  })

  test("treats a fresh heartbeat as live", () => {
    expect(
      isInboxCoexistHeartbeatStale(
        new Date("2026-09-13T12:02:30.000Z"),
        new Date("2026-09-13T12:03:00.000Z"),
      ),
    ).toBe(false)
  })
})

describe("toInboxCoexistProgress", () => {
  test("projects the live row into inbox DTO fields", () => {
    expect(
      toInboxCoexistProgress(
        row({
          importedContactCount: 120,
          importedMessageCount: 0,
          currentStep: "phase=contacts page 13 processed",
        }),
      ),
    ).toEqual({
      id: "run-1",
      channel: "messenger",
      status: "running",
      phase: "contacts",
      importedContactCount: 120,
      importedMessageCount: 0,
      currentPageNumber: 13,
      currentStep: "phase=contacts page 13 processed",
      currentError: null,
      lastHeartbeatAt: null,
    })
  })
})
