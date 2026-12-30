import type { MessageReplyEntity } from "@chatbotx.io/sdk"
import type { MessageResourceWithRelations } from "../schema/resource"

/** What the bubble shows above a message that replies to an earlier one. */
export type ReplyQuote = {
  /** The quoted message, when it is among the loaded ones. */
  message: MessageResourceWithRelations | null
}

/** The channel id of the message this one replies to, if it is a reply. */
export const replyTargetSourceId = (
  contentAttributes: unknown,
): string | undefined => {
  if (!contentAttributes || typeof contentAttributes !== "object") {
    return
  }
  const attrs = contentAttributes as Partial<MessageReplyEntity>
  const sourceId = attrs.replyTo?.sourceId
  return attrs.type === "message_reply" &&
    typeof sourceId === "string" &&
    sourceId.length > 0
    ? sourceId
    : undefined
}

/**
 * Finds the quoted message for every reply in `messages`, keyed by the
 * reply's id. A reply whose target is not loaded still gets an entry (with a
 * null message) so the bubble can say it is a reply.
 */
export const resolveReplyQuotes = (
  messages: MessageResourceWithRelations[],
): Map<string, ReplyQuote> => {
  const quotes = new Map<string, ReplyQuote>()
  let bySourceId: Map<string, MessageResourceWithRelations> | null = null
  for (const message of messages) {
    const target = replyTargetSourceId(message.contentAttributes)
    if (!target) {
      continue
    }
    if (!bySourceId) {
      bySourceId = new Map()
      for (const candidate of messages) {
        if (candidate.sourceId && candidate.messageType !== "activity") {
          bySourceId.set(candidate.sourceId, candidate)
        }
      }
    }
    quotes.set(message.id, { message: bySourceId.get(target) ?? null })
  }
  return quotes
}
