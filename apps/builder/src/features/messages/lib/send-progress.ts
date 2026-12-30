// How far an agent's outgoing message has got, read from what the row already
// carries: the channel's id (`sourceId`) is written once the channel accepted
// it, `sendError` once it gave up.

/**
 * A message with neither an id nor an error is "sending" only this long. Past
 * it the status is unknown (a channel that never returns an id, or a "sent"
 * notice this tab missed) and nothing is shown.
 */
export const SENDING_WINDOW_MS = 3 * 60 * 1000

export type SendStatus = "sending" | "sent" | "failed"

type Sendable = {
  messageType: string
  senderType?: string | null
  sourceId?: string | null
  sendError?: string | null
  deletedAt?: Date | string | null
  createdAt: Date | string
}

const timeOf = (message: Pick<Sendable, "createdAt">) =>
  new Date(message.createdAt).getTime()

/** Null for anything that is not a message an agent sent from the inbox. */
export const sendStatusOf = (
  message: Sendable,
  now: number,
): SendStatus | null => {
  if (
    message.messageType !== "outgoing" ||
    message.senderType !== "user" ||
    message.deletedAt != null
  ) {
    return null
  }
  if (message.sendError) {
    return "failed"
  }
  if (message.sourceId) {
    return "sent"
  }
  return now - timeOf(message) < SENDING_WINDOW_MS ? "sending" : null
}

/** Whether any message is still on its way out. */
export const hasSending = (messages: Sendable[], now: number): boolean =>
  messages.some((message) => sendStatusOf(message, now) === "sending")

/**
 * Sends further apart than this are separate runs: a reply from ten minutes
 * ago is not part of the batch going out now.
 */
export const RUN_GAP_MS = 2 * 60 * 1000

export type SendProgress = {
  total: number
  sent: number
  waiting: number
  failed: number
}

/**
 * Counts for the run of sends in progress. `messages` is oldest first. The run
 * starts at the oldest message still waiting, reaches back over the agent
 * messages sent just before it (so the "sent" count grows as the batch goes
 * out instead of restarting), and runs to the end of the list. Null when
 * nothing is waiting.
 */
export const sendProgress = (
  messages: Sendable[],
  now: number,
): SendProgress | null => {
  const statuses = messages.map((message) => sendStatusOf(message, now))
  let start = statuses.indexOf("sending")
  if (start === -1) {
    return null
  }
  while (
    start > 0 &&
    statuses[start - 1] !== null &&
    timeOf(messages[start]) - timeOf(messages[start - 1]) <= RUN_GAP_MS
  ) {
    start -= 1
  }

  const progress: SendProgress = { total: 0, sent: 0, waiting: 0, failed: 0 }
  for (const status of statuses.slice(start)) {
    if (status === null) {
      continue
    }
    progress.total += 1
    if (status === "sent") {
      progress.sent += 1
    } else if (status === "failed") {
      progress.failed += 1
    } else {
      progress.waiting += 1
    }
  }
  return progress
}
