import { MARKED_UNREAD_ATTRIBUTE } from "@chatbotx.io/database/partials"
import { isAfter } from "date-fns"

type ReadState = {
  agentLastReadAt?: Date | string | null
  contactLastReadAt?: Date | string | null
  additionalAttributes?: unknown
}

const attributesOf = (conversation: ReadState): Record<string, unknown> =>
  typeof conversation.additionalAttributes === "object" &&
  conversation.additionalAttributes !== null
    ? (conversation.additionalAttributes as Record<string, unknown>)
    : {}

/**
 * Whether the chat list shows a conversation as unread: a person marked it
 * unread by hand, or the customer's side moved at or after the last time
 * someone read it here.
 */
export function isConversationUnread(conversation: ReadState): boolean {
  if (attributesOf(conversation)[MARKED_UNREAD_ATTRIBUTE] === true) {
    return true
  }
  return Boolean(
    conversation.agentLastReadAt &&
      conversation.contactLastReadAt &&
      !isAfter(conversation.agentLastReadAt, conversation.contactLastReadAt),
  )
}

/** The conversation's attributes with the hand-set "unread" flag on or off. */
export function withMarkedUnread(
  conversation: ReadState,
  markedUnread: boolean,
): Record<string, unknown> {
  const { [MARKED_UNREAD_ATTRIBUTE]: _dropped, ...rest } =
    attributesOf(conversation)
  return markedUnread ? { ...rest, [MARKED_UNREAD_ATTRIBUTE]: true } : rest
}
