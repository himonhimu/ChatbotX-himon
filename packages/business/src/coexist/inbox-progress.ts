import type {
  CoexistChannel,
  CoexistLiveInboxRunRow,
  CoexistRunStatus,
} from "@chatbotx.io/database/repositories"

/** Banner + force-resume treat a heartbeat older than this as stalled. */
export const INBOX_COEXIST_STALE_MS = 2 * 60 * 1000

export const isInboxCoexistHeartbeatStale = (
  lastHeartbeatAt: Date | string | null,
  now = new Date(),
): boolean => {
  if (lastHeartbeatAt == null) {
    return true
  }
  const heartbeatAt =
    lastHeartbeatAt instanceof Date
      ? lastHeartbeatAt
      : new Date(lastHeartbeatAt)
  if (Number.isNaN(heartbeatAt.getTime())) {
    return true
  }
  return now.getTime() - heartbeatAt.getTime() >= INBOX_COEXIST_STALE_MS
}

export const inboxCoexistPhases = [
  "starting",
  "contacts",
  "messages",
  "waiting",
] as const

export type InboxCoexistPhase = (typeof inboxCoexistPhases)[number]

export type InboxCoexistProgress = {
  id: string
  channel: CoexistChannel
  status: Extract<CoexistRunStatus, "init" | "running" | "waiting">
  phase: InboxCoexistPhase
  importedContactCount: number
  importedMessageCount: number
  currentPageNumber: number | null
  currentStep: string | null
  currentError: string | null
  lastHeartbeatAt: Date | null
}

const PAGE_NUMBER_IN_STEP = /page (\d+)/i

export const parseCoexistPageNumber = (
  run: Pick<CoexistLiveInboxRunRow, "currentPageNumber" | "currentStep">,
): number | null => {
  if (run.currentPageNumber > 0) {
    return run.currentPageNumber
  }
  if (!run.currentStep) {
    return null
  }
  const match = run.currentStep.match(PAGE_NUMBER_IN_STEP)
  return match ? Number(match[1]) : null
}

export const deriveInboxCoexistPhase = (
  run: Pick<
    CoexistLiveInboxRunRow,
    "channel" | "status" | "currentStep" | "messengerSyncPhase"
  >,
): InboxCoexistPhase => {
  if (run.status === "waiting") {
    return "waiting"
  }

  if (run.channel === "messenger") {
    if (run.messengerSyncPhase === "messages") {
      return "messages"
    }
    if (run.status === "init" && !run.currentStep) {
      return "starting"
    }
    return "contacts"
  }

  if (run.channel === "whatsapp") {
    const step = run.currentStep ?? ""
    if (step.includes("waiting")) {
      return "waiting"
    }
    if (run.status === "init" && !step) {
      return "starting"
    }
    return "messages"
  }

  if (run.status === "init" && !run.currentStep) {
    return "starting"
  }
  return "messages"
}

export const toInboxCoexistProgress = (
  run: CoexistLiveInboxRunRow,
): InboxCoexistProgress => ({
  id: run.id,
  channel: run.channel,
  status: run.status as InboxCoexistProgress["status"],
  phase: deriveInboxCoexistPhase(run),
  importedContactCount: run.importedContactCount,
  importedMessageCount: run.importedMessageCount,
  currentPageNumber: parseCoexistPageNumber(run),
  currentStep: run.currentStep,
  currentError: run.currentError,
  lastHeartbeatAt: run.lastHeartbeatAt,
})
