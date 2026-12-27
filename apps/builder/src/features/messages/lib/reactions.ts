// A reaction is stored as an `activity` message, never on the reacted message
// itself:
//
//  - the contact's, written by the worker (`processMessageReaction`):
//    sourceId `<reacted message id>-reaction-<action>`
//  - the Page's, written by `reactToMessageAction` when an agent reacts from
//    the inbox: sourceId `<reacted message id>-page-reaction-<action>-<ms>`
//
// with text `Reacted <emoji>` / `Removed a reaction`. Shown as its own line a
// reaction lands at the bottom of the thread, far from the message it belongs
// to — so the thread pins the emoji on the reacted bubble instead and drops
// the activity line.

const PAGE_REACTION_SOURCE_ID_RE = /^(.+)-page-reaction-(react|unreact)-\d+$/
const CONTACT_REACTION_SOURCE_ID_RE = /^(.+)-reaction-(react|unreact)$/
const REACTED_TEXT_RE = /^Reacted\s+(.+)$/

type ReactionAction = "react" | "unreact"

/**
 * `sourceId` for a Page-side reaction row. Unique per event (wall-clock
 * suffix) so react -> unreact -> react always yields three rows whose order
 * is unambiguous.
 */
export const pageReactionSourceId = (
  reactedSourceId: string,
  action: ReactionAction,
  at: number = Date.now(),
): string => `${reactedSourceId}-page-reaction-${action}-${at}`

type ReactionSourceMessage = {
  id: string
  createdAt: Date | string
  messageType: string
  sourceId?: string | null
  text?: string | null
}

export type MessageReaction = {
  /** Emoji the contact reacted with. */
  contact?: string
  /** Emoji the Page (an agent) reacted with. */
  page?: string
}

export type MessageReactions = {
  /** Reactions currently on a message, keyed by the reacted message's `id`. */
  byMessageId: Map<string, MessageReaction>
  /** Reaction activity rows that are now shown on a bubble instead. */
  hiddenMessageIds: Set<string>
}

const parseReactionSourceId = (
  sourceId: string,
): {
  target: string
  action: ReactionAction
  side: "contact" | "page"
} | null => {
  const page = PAGE_REACTION_SOURCE_ID_RE.exec(sourceId)
  if (page) {
    return { target: page[1], action: page[2] as ReactionAction, side: "page" }
  }
  const contact = CONTACT_REACTION_SOURCE_ID_RE.exec(sourceId)
  if (contact) {
    return {
      target: contact[1],
      action: contact[2] as ReactionAction,
      side: "contact",
    }
  }
  return null
}

/**
 * Folds the reaction activity rows of a loaded thread into per-message emoji.
 *
 * The newest row per reacted message and side wins, so a later "unreact"
 * clears an earlier reaction. A row is only hidden when the message it points
 * at is loaded; otherwise (the target sits on an older page, or was never
 * stored) it stays visible as a plain activity line so the reaction is never
 * lost.
 */
export function resolveMessageReactions(
  messages: readonly ReactionSourceMessage[],
): MessageReactions {
  const messageIdBySourceId = new Map<string, string>()
  for (const message of messages) {
    if (message.sourceId && message.messageType !== "activity") {
      messageIdBySourceId.set(message.sourceId, message.id)
    }
  }

  const latest = new Map<string, { at: number; emoji: string | null }>()
  const hiddenMessageIds = new Set<string>()

  for (const message of messages) {
    if (message.messageType !== "activity" || !message.sourceId) {
      continue
    }
    const parsed = parseReactionSourceId(message.sourceId)
    const targetId = parsed ? messageIdBySourceId.get(parsed.target) : undefined
    if (!(parsed && targetId)) {
      continue
    }
    hiddenMessageIds.add(message.id)

    const key = `${parsed.side}:${targetId}`
    const at = new Date(message.createdAt).getTime()
    const previous = latest.get(key)
    if (previous && previous.at > at) {
      continue
    }
    const emoji =
      parsed.action === "react"
        ? (REACTED_TEXT_RE.exec(message.text ?? "")?.[1]?.trim() ?? null)
        : null
    latest.set(key, { at, emoji })
  }

  const byMessageId = new Map<string, MessageReaction>()
  for (const [key, { emoji }] of latest) {
    if (!emoji) {
      continue
    }
    const separator = key.indexOf(":")
    const side = key.slice(0, separator) as "contact" | "page"
    const targetId = key.slice(separator + 1)
    byMessageId.set(targetId, { ...byMessageId.get(targetId), [side]: emoji })
  }

  return { byMessageId, hiddenMessageIds }
}
