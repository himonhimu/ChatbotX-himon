import { type DatabaseClient, db, sql } from "../../client"
import { unreadConversationSql } from "../../queries/conversation-unread"

export const conversationUnreadRepository = {
  /**
   * How many of a workspace's conversations are unread, by the same rule as
   * the inbox's "Unread" filter: archived chats and blocked contacts are left
   * out. Stops counting at `cap`.
   */
  async count(
    input: { workspaceId: string; cap: number },
    tx: DatabaseClient = db,
  ): Promise<number> {
    // Written out with the table name on every column: the unread rule's
    // subqueries would otherwise read their own message's `id`.
    const result = await tx.execute<{ count: number }>(sql`
      SELECT cast(count(*) AS int) AS count FROM (
        SELECT 1
        FROM "Conversation"
        WHERE "Conversation"."workspaceId" = ${input.workspaceId}
          AND "Conversation"."archivedAt" IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM "Contact"
            WHERE "Contact"."id" = "Conversation"."contactId"
              AND "Contact"."blockedAt" IS NOT NULL
          )
          AND ${unreadConversationSql({
            id: sql`"Conversation"."id"`,
            agentLastReadAt: sql`"Conversation"."agentLastReadAt"`,
            lastActivityAt: sql`"Conversation"."lastActivityAt"`,
            additionalAttributes: sql`"Conversation"."additionalAttributes"`,
          })}
        LIMIT ${input.cap}
      ) AS unread
    `)
    return Number(result.rows[0]?.count ?? 0)
  },
}
