import { type AnyColumn, type SQL, sql } from "drizzle-orm"
import { MARKED_UNREAD_ATTRIBUTE } from "../partials/conversation"
import { messageModel } from "../schema"

type UnreadColumns = {
  id: AnyColumn | SQL
  agentLastReadAt: AnyColumn | SQL
  lastActivityAt: AnyColumn | SQL
  additionalAttributes: AnyColumn | SQL
}

/**
 * A conversation nobody has dealt with yet. Either a person marked it unread
 * by hand, or the customer wrote after it was last opened here and no person
 * answered since. An answer counts whether it was typed in this inbox or
 * elsewhere (e.g. Meta Business Inbox, which comes back as an echo with
 * sender type "user"); a bot or API message does not.
 *
 * Newer activity alone is not enough: every outgoing message moves
 * `lastActivityAt` too. That cheap comparison only narrows the rows before
 * the messages are looked at.
 *
 * The columns must render with their table (or alias): a bare `"id"` would
 * bind to the message inside the subqueries.
 */
export const unreadConversationSql = (conversation: UnreadColumns): SQL => sql`(
  ${conversation.additionalAttributes}->>'${sql.raw(MARKED_UNREAD_ATTRIBUTE)}' = 'true'
  OR (
    ${conversation.lastActivityAt} > ${conversation.agentLastReadAt}
    AND EXISTS (
      SELECT 1 FROM ${messageModel} AS "unreadIn"
      WHERE "unreadIn"."conversationId" = ${conversation.id}
        AND "unreadIn"."messageType" = 'incoming'
        AND "unreadIn"."deletedAt" IS NULL
        AND "unreadIn"."createdAt" > ${conversation.agentLastReadAt}
        AND NOT EXISTS (
          SELECT 1 FROM ${messageModel} AS "unreadOut"
          WHERE "unreadOut"."conversationId" = ${conversation.id}
            AND "unreadOut"."messageType" = 'outgoing'
            AND "unreadOut"."senderType" = 'user'
            AND "unreadOut"."deletedAt" IS NULL
            AND "unreadOut"."createdAt" > "unreadIn"."createdAt"
        )
    )
  )
)`

/** The same rule as a relational-query `where` part. */
export const unreadConversationWhere = (): {
  RAW: (table: Record<string, AnyColumn>) => SQL
} => ({
  RAW: (table) =>
    unreadConversationSql({
      id: table.id,
      agentLastReadAt: table.agentLastReadAt,
      lastActivityAt: table.lastActivityAt,
      additionalAttributes: table.additionalAttributes,
    }),
})
