import {
  agentReportRepository,
  contactInboxRepository,
} from "@chatbotx.io/database/repositories"
import {
  type MetaCapiEventChannel,
  metaCapiEventChannelSchema,
} from "@chatbotx.io/database/schema"
import { conversationService } from "../conversation/service"
import { logger } from "../logger"
import { capiEventDedupsPerUtcDay } from "../meta-conversions/channel-policy"
import { metaConversionsService } from "../meta-conversions/service"
import { orderPurchaseValue, PANEL_ORDER_CURRENCY } from "./catalog"

/**
 * What happened on the Facebook side: `queued` — a Purchase event is on its
 * way to Meta; `skipped` — the chat is not on a Meta channel, or the order has
 * no value to report; `failed` — it could not be queued (logged).
 */
export type FacebookConversion = "queued" | "skipped" | "failed"

export type ChatConversion = {
  /** The chat's lead stage is now "converted". */
  leadStage: boolean
  facebook: FacebookConversion
}

export type MarkChatConvertedInput = {
  workspaceId: string
  conversationId: string
  orderId: number
  productsTotal: number
  discount: number
}

/**
 * One Purchase per panel order. WhatsApp is the exception: Meta takes one
 * event per contact per day there, so a second order on the same day reuses
 * the day's key and is not sent twice.
 */
export function orderPurchaseSourceKey(input: {
  channel: MetaCapiEventChannel
  contactInboxId: string
  orderId: number
  utcDay: string
}): string {
  const segment = capiEventDedupsPerUtcDay(input.channel, "business_messaging")
    ? input.utcDay
    : String(input.orderId)
  return `orderPanel:${input.contactInboxId}:${segment}`
}

/**
 * Marks a chat as converted once its order exists in the panel: the lead stage
 * here, and a Purchase event to Meta for Messenger, Instagram and WhatsApp
 * chats. Never throws — the order is already placed, so a failure here must
 * not look like a failed order.
 */
export async function markChatConverted(
  input: MarkChatConvertedInput,
): Promise<ChatConversion> {
  const [leadStage, facebook] = await Promise.all([
    setConverted(input),
    sendPurchase(input),
  ])
  return { leadStage, facebook }
}

async function setConverted(input: MarkChatConvertedInput): Promise<boolean> {
  try {
    await conversationService.setLeadStage({
      workspaceId: input.workspaceId,
      id: input.conversationId,
      leadStage: "converted",
    })
    return true
  } catch (error) {
    logger.error(
      { err: error, conversationId: input.conversationId },
      "Could not mark a chat as converted after a panel order",
    )
    return false
  }
}

async function sendPurchase(
  input: MarkChatConvertedInput,
): Promise<FacebookConversion> {
  try {
    const value = orderPurchaseValue(input)
    if (!value) {
      return "skipped"
    }
    const chat = await agentReportRepository.findConversationContactPhone({
      workspaceId: input.workspaceId,
      conversationId: input.conversationId,
    })
    if (!chat) {
      return "skipped"
    }
    const contactInbox = await contactInboxRepository.findMostRecentByContact({
      contactId: chat.contactId,
      workspaceId: input.workspaceId,
    })
    const channel = metaCapiEventChannelSchema.safeParse(contactInbox?.channel)
    if (!(contactInbox && channel.success)) {
      return "skipped"
    }
    await metaConversionsService.enqueueEvent({
      workspaceId: input.workspaceId,
      channel: channel.data,
      contactInboxId: contactInbox.id,
      inboxId: contactInbox.inboxId,
      source: "orderPanel",
      sourceKey: orderPurchaseSourceKey({
        channel: channel.data,
        contactInboxId: contactInbox.id,
        orderId: input.orderId,
        utcDay: metaConversionsService.formatUtcDay(new Date()),
      }),
      eventName: "Purchase",
      actionSource: "business_messaging",
      value,
      currency: PANEL_ORDER_CURRENCY,
      contentName: `Order #${input.orderId}`,
    })
    return "queued"
  } catch (error) {
    logger.error(
      { err: error, conversationId: input.conversationId },
      "Could not queue a Meta Purchase event for a panel order",
    )
    return "failed"
  }
}
