import {
  channelTypes,
  conversationBotCategories,
  conversationStatuses,
  messageTypes,
  senderTypes,
} from "@chatbotx.io/database/partials"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"
import { contactFilterRequest } from "@/features/contact-filter/schema"
import { cursorPaginationRequest } from "@/lib/pagination"

export const listConversationsRequest = z.object({
  workspaceId: zodBigintAsString(),
  botCategory: conversationBotCategories.optional(),
  assignedId: z.string().nullable().optional(),
  channel: z.union([channelTypes]).optional(),
  // One connected inbox (e.g. a single Facebook Page). `all` is the list
  // filter's "no restriction" sentinel.
  inboxId: z.union([z.literal("all"), zodBigintAsString()]).optional(),
  status: z.array(conversationStatuses).optional(),
  keyword: z.string().optional(),
  botEnabled: z.boolean().nullish(),
  tags: z
    .array(
      z.enum(["noAdminReply", "unread", "followUp", "archived", "blocked"]),
    )
    .optional(),
  contactFilter: contactFilterRequest.shape.contactFilter.optional(),
  ...cursorPaginationRequest.shape,
})
export type ListConversationsRequest = z.infer<typeof listConversationsRequest>

export const searchMessagesRequest = z.object({
  workspaceId: zodBigintAsString(),
  keyword: z.string().max(200),
  inboxId: z.union([z.literal("all"), zodBigintAsString()]).optional(),
})

export const messageSearchHit = z.object({
  id: z.string(),
  createdAt: z.date(),
  conversationId: z.string(),
  // The part of the message around the match.
  excerpt: z.string(),
  messageType: messageTypes,
  senderType: senderTypes,
  senderId: z.string().nullable(),
  contactName: z.string().nullable(),
})
export type MessageSearchHit = z.infer<typeof messageSearchHit>

export const searchMessagesResponse = z.object({
  data: z.array(messageSearchHit),
})

export type PostDetails = {
  text?: string
  picture?: string
  from?: { id: string; name: string }
  createdAt: string
  link?: string
}
