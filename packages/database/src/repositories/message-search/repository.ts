import {
  and,
  type DatabaseClient,
  db,
  desc,
  eq,
  inArray,
  isNull,
  sql,
} from "../../client"
import type { MessageType, SenderType } from "../../partials/message"
import {
  contactInboxModel,
  contactModel,
  conversationModel,
  messageModel,
} from "../../schema"

export type MessageSearchRow = {
  id: string
  createdAt: Date
  conversationId: string
  text: string | null
  messageType: MessageType
  senderType: SenderType
  senderId: string | null
  contactName: string | null
}

export const messageSearchRepository = {
  /**
   * Newest messages of a workspace whose text contains `pattern` — an ILIKE
   * pattern the caller has already escaped. Deleted messages, activity rows
   * and blocked contacts are left out.
   */
  async searchByText(
    input: {
      workspaceId: string
      pattern: string
      inboxId?: string
      limit: number
    },
    tx: DatabaseClient = db,
  ): Promise<MessageSearchRow[]> {
    return await tx
      .select({
        id: messageModel.id,
        createdAt: messageModel.createdAt,
        conversationId: messageModel.conversationId,
        text: messageModel.text,
        messageType: messageModel.messageType,
        senderType: messageModel.senderType,
        senderId: messageModel.senderId,
        contactName: contactModel.fullName,
      })
      .from(messageModel)
      .innerJoin(
        conversationModel,
        and(
          eq(conversationModel.id, messageModel.conversationId),
          eq(conversationModel.workspaceId, input.workspaceId),
        ),
      )
      .innerJoin(contactModel, eq(contactModel.id, conversationModel.contactId))
      .where(
        and(
          eq(messageModel.workspaceId, input.workspaceId),
          inArray(messageModel.messageType, ["incoming", "outgoing"]),
          isNull(messageModel.deletedAt),
          isNull(contactModel.blockedAt),
          sql`${messageModel.text} ILIKE ${input.pattern}`,
          input.inboxId
            ? inArray(
                messageModel.contactInboxId,
                tx
                  .select({ id: contactInboxModel.id })
                  .from(contactInboxModel)
                  .where(eq(contactInboxModel.inboxId, input.inboxId)),
              )
            : undefined,
        ),
      )
      .orderBy(desc(messageModel.createdAt))
      .limit(input.limit)
  },
}
