import {
  and,
  asc,
  type DatabaseClient,
  db,
  desc,
  eq,
  gte,
  inArray,
  isNull,
  lt,
  or,
  sql,
} from "../../client"
import {
  contactModel,
  conversationModel,
  messageModel,
  userModel,
} from "../../schema"

export type AgentReportWindow = {
  from: Date
  to: Date
  workspaceId?: string
  // Hard cap so one oversized range cannot pull the whole Message table.
  limit: number
}

export type AgentReportMessageRow = {
  createdAt: Date
  senderId: string | null
  conversationId: string
}

export type AgentReportIncomingRow = {
  createdAt: Date
  conversationId: string
}

export type AgentReportSlipRow = AgentReportMessageRow & {
  id: string
  workspaceId: string
  text: string
}

// Cheap SQL pre-filter for messages that may be an order confirmation. The
// exact decision (and the amount) is made in `@chatbotx.io/business`
// (`agent-report/order-amount.ts`) — keep the two in step: every pattern that
// module accepts must be matched by at least one line here.
// Built on demand, not at import time, so merely loading the repositories
// barrel never needs the query builder.
const orderSlipCandidate = () =>
  or(
    sql`${messageModel.text} ILIKE '%মোট%=%'`,
    sql`${messageModel.text} ILIKE '%total%=%'`,
    sql`${messageModel.text} ILIKE '%অডার%=%'`,
    sql`${messageModel.text} ILIKE '%order%-%'`,
    // A Bangladeshi mobile number: the customer's phone on the slip.
    sql`${messageModel.text} ~ '[0০][1১][0-9০-৯]{9}'`,
    sql`${messageModel.text} ~* '^[[:space:]]*(order|অডার|অর্ডার)'`,
  )

function agentMessageWhere(window: AgentReportWindow) {
  return and(
    gte(messageModel.createdAt, window.from),
    lt(messageModel.createdAt, window.to),
    eq(messageModel.messageType, "outgoing"),
    // Bot, API and system sends are not a person's work.
    eq(messageModel.senderType, "user"),
    eq(messageModel.type, "message"),
    isNull(messageModel.deletedAt),
    window.workspaceId
      ? eq(messageModel.workspaceId, window.workspaceId)
      : undefined,
  )
}

/**
 * Raw reads behind the admin agent reports (orders per user, activity).
 * Reads the primary `Message` table only — message shards are not consulted.
 */
export const agentReportRepository = {
  async listAgentMessages(
    window: AgentReportWindow,
    tx: DatabaseClient = db,
  ): Promise<AgentReportMessageRow[]> {
    return await tx
      .select({
        createdAt: messageModel.createdAt,
        senderId: messageModel.senderId,
        conversationId: messageModel.conversationId,
      })
      .from(messageModel)
      .where(agentMessageWhere(window))
      .orderBy(asc(messageModel.createdAt))
      .limit(window.limit)
  },

  async listIncomingMessages(
    window: AgentReportWindow,
    tx: DatabaseClient = db,
  ): Promise<AgentReportIncomingRow[]> {
    return await tx
      .select({
        createdAt: messageModel.createdAt,
        conversationId: messageModel.conversationId,
      })
      .from(messageModel)
      .where(
        and(
          gte(messageModel.createdAt, window.from),
          lt(messageModel.createdAt, window.to),
          eq(messageModel.messageType, "incoming"),
          eq(messageModel.type, "message"),
          isNull(messageModel.deletedAt),
          window.workspaceId
            ? eq(messageModel.workspaceId, window.workspaceId)
            : undefined,
        ),
      )
      .orderBy(asc(messageModel.createdAt))
      .limit(window.limit)
  },

  async listOrderSlipCandidates(
    window: AgentReportWindow,
    tx: DatabaseClient = db,
  ): Promise<AgentReportSlipRow[]> {
    const rows = await tx
      .select({
        id: messageModel.id,
        createdAt: messageModel.createdAt,
        senderId: messageModel.senderId,
        conversationId: messageModel.conversationId,
        workspaceId: messageModel.workspaceId,
        text: messageModel.text,
      })
      .from(messageModel)
      .where(and(agentMessageWhere(window), orderSlipCandidate()))
      .orderBy(asc(messageModel.createdAt))
      .limit(window.limit)

    return rows.map((row) => ({ ...row, text: row.text ?? "" }))
  },

  /** Users who sent a message by hand in the workspace since `since`. */
  async listActiveSenderIds(
    input: { workspaceId: string; since: Date },
    tx: DatabaseClient = db,
  ): Promise<string[]> {
    const rows = await tx
      .selectDistinct({ senderId: messageModel.senderId })
      .from(messageModel)
      .where(
        and(
          gte(messageModel.createdAt, input.since),
          eq(messageModel.workspaceId, input.workspaceId),
          eq(messageModel.messageType, "outgoing"),
          eq(messageModel.senderType, "user"),
          eq(messageModel.type, "message"),
          isNull(messageModel.deletedAt),
        ),
      )
    return rows.flatMap((row) => (row.senderId ? [row.senderId] : []))
  },

  /**
   * The contact's phone number of one conversation, or null when the
   * conversation is not in this workspace.
   */
  async findConversationContactPhone(
    input: { workspaceId: string; conversationId: string },
    tx: DatabaseClient = db,
  ): Promise<{ contactId: string; phoneNumber: string | null } | null> {
    const [row] = await tx
      .select({
        contactId: conversationModel.contactId,
        phoneNumber: contactModel.phoneNumber,
      })
      .from(conversationModel)
      .innerJoin(contactModel, eq(contactModel.id, conversationModel.contactId))
      .where(
        and(
          eq(conversationModel.id, input.conversationId),
          eq(conversationModel.workspaceId, input.workspaceId),
        ),
      )
      .limit(1)
    return row ?? null
  },

  /** The contact's own phone number per conversation (missing when unset). */
  async listConversationContactPhones(
    conversationIds: string[],
    tx: DatabaseClient = db,
  ): Promise<{ conversationId: string; phoneNumber: string | null }[]> {
    if (conversationIds.length === 0) {
      return []
    }
    return await tx
      .select({
        conversationId: conversationModel.id,
        phoneNumber: contactModel.phoneNumber,
      })
      .from(conversationModel)
      .innerJoin(contactModel, eq(contactModel.id, conversationModel.contactId))
      .where(inArray(conversationModel.id, conversationIds))
  },

  /**
   * Messages of these conversations that contain a Bangladeshi mobile number,
   * customer messages first, then newest first. Time-bounded like every other
   * read here so it never scans the whole `Message` table.
   */
  async listPhoneMessages(
    input: {
      conversationIds: string[]
      from: Date
      to: Date
      limit: number
    },
    tx: DatabaseClient = db,
  ): Promise<{ conversationId: string; text: string; incoming: boolean }[]> {
    if (input.conversationIds.length === 0) {
      return []
    }
    const rows = await tx
      .select({
        conversationId: messageModel.conversationId,
        text: messageModel.text,
        messageType: messageModel.messageType,
      })
      .from(messageModel)
      .where(
        and(
          inArray(messageModel.conversationId, input.conversationIds),
          gte(messageModel.createdAt, input.from),
          lt(messageModel.createdAt, input.to),
          eq(messageModel.type, "message"),
          isNull(messageModel.deletedAt),
          sql`${messageModel.text} ~ '[0০][ -]?[1১]([ -]?[0-9০-৯]){9}'`,
        ),
      )
      .orderBy(
        sql`(${messageModel.messageType} = 'incoming') DESC`,
        desc(messageModel.createdAt),
      )
      .limit(input.limit)

    return rows.map((row) => ({
      conversationId: row.conversationId,
      text: row.text ?? "",
      incoming: row.messageType === "incoming",
    }))
  },

  async listUserNames(
    ids: string[],
    tx: DatabaseClient = db,
  ): Promise<{ id: string; name: string | null; email: string | null }[]> {
    if (ids.length === 0) {
      return []
    }
    return await tx
      .select({
        id: userModel.id,
        name: userModel.name,
        email: userModel.email,
      })
      .from(userModel)
      .where(inArray(userModel.id, ids))
  },
}
