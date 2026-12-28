/**
 * Who a message came from, as the inbox words it:
 * - `customer` — the contact;
 * - `user` — a team member who sent it from this panel;
 * - `mbi` — the Page itself, sent outside this panel (Meta Business Inbox);
 * - `bot` — automation (flows, AI, API).
 * Activity rows (reactions, system notes) have no sender to show.
 */
export type MessageSenderKind = "customer" | "user" | "mbi" | "bot"

type SenderFields = {
  messageType?: string | null
  senderType?: string | null
  // Typed loosely: the message resource carries the id as an opaque bigint.
  senderId?: unknown
}

const senderIdOf = (message: SenderFields): string | null =>
  message.senderId === null ||
  message.senderId === undefined ||
  message.senderId === ""
    ? null
    : String(message.senderId)

export function resolveSenderKind(
  message: SenderFields,
): MessageSenderKind | null {
  if (message.messageType === "incoming") {
    return "customer"
  }
  if (message.messageType !== "outgoing") {
    return null
  }
  if (message.senderType !== "user") {
    return "bot"
  }
  // A panel send always records who typed it; an outgoing message without a
  // sender arrived as an echo of something sent elsewhere.
  return senderIdOf(message) ? "user" : "mbi"
}

type SenderLabels = {
  customer: string
  mbi: string
  bot: string
  /** Shown for a team member who is no longer in the workspace. */
  unknownUser: string
}

/** The short name shown for a message's sender, or `null` for activity rows. */
export function resolveSenderLabel(
  message: SenderFields,
  userNames: ReadonlyMap<string, string>,
  labels: SenderLabels,
): string | null {
  const kind = resolveSenderKind(message)
  if (kind === null) {
    return null
  }
  if (kind === "user") {
    return userNames.get(senderIdOf(message) ?? "") ?? labels.unknownUser
  }
  return labels[kind]
}
