import z from "zod"

/**
 * `inboxStatuses` is defined in `@chatbotx.io/utils/conversation` so a
 * "use client" component (e.g. the broadcast inbox picker) can use it without
 * depending on the database layer. Re-exported here because this has long
 * been the import site for the rest of the repo; both paths resolve to the
 * same enum. Mirrors the `channelTypes` precedent.
 */
export {
  type InboxStatus,
  inboxStatuses,
} from "@chatbotx.io/utils/conversation"

export const conversationBotCategories = z.enum(["bot", "human", "all"])
export type ConversationBotCategory = z.infer<typeof conversationBotCategories>

export const conversationStatuses = z.enum([
  "noAdminReply",
  "unread",
  "followUp",
  "archived",
  "blocked",
])
export type ConversationStatus = z.infer<typeof conversationStatuses>

export const assignerFilterTypes = z.enum(["all", "unassigned"])
export type AssignerFilterType =
  (typeof assignerFilterTypes)[keyof typeof assignerFilterTypes]

export const inboxDisconnectReasons = z.enum([
  "manual",
  "workspace_purge",
  "trial_expired",
  "tenant_suspended",
  "token_revoked",
])
export type InboxDisconnectReason = z.infer<typeof inboxDisconnectReasons>

// Sales pipeline position of a conversation, mirroring the lead stages of
// Meta's Leads Centre. Stored in `Conversation.additionalAttributes.leadStage`
// (no dedicated column); a conversation with no stored value is in `intake`.
export const leadStages = [
  "intake",
  "qualified",
  "converted",
  "lost",
  "notQualified",
] as const
export type LeadStage = (typeof leadStages)[number]
export const DEFAULT_LEAD_STAGE: LeadStage = "intake"

export function resolveLeadStage(attributes: unknown): LeadStage {
  const stored =
    attributes && typeof attributes === "object"
      ? (attributes as { leadStage?: unknown }).leadStage
      : undefined
  return leadStages.includes(stored as LeadStage)
    ? (stored as LeadStage)
    : DEFAULT_LEAD_STAGE
}

export type ConversationAttributes = {
  phoneNumber?: string
  leadStage?: LeadStage
  challenge?: {
    type: "step"
    data: {
      flowId: string
      flowVersionId?: string
      nodeId: string
      stepId: string
      attempts: number
      lastAttemptAt: Date
      appointmentId?: string
      challengeId?: string
    }
  }
}

/**
 * Key in `Conversation.additionalAttributes` set by "Mark as Unread" and
 * cleared when the chat is read or answered. Letters only: it is written
 * into SQL as is.
 */
export const MARKED_UNREAD_ATTRIBUTE = "markedUnread"
