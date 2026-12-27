import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

export const resumeInboxCoexistProgressRequest = z.object({
  workspaceId: zodBigintAsString(),
  runId: zodBigintAsString(),
})
export type ResumeInboxCoexistProgressRequest = z.infer<
  typeof resumeInboxCoexistProgressRequest
>

/** Start loading ONE conversation's Messenger history (inbox button). */
export const loadConversationHistoryRequest = z.object({
  workspaceId: zodBigintAsString(),
  conversationId: zodBigintAsString(),
})
export const loadConversationHistoryResponse = z.object({
  jobId: z.string(),
})

/**
 * Where to see this contact on Facebook (inbox button). `url` is the thread in
 * the Page's Facebook inbox — Meta exposes no personal-profile link for a
 * Messenger customer — or `null` when Facebook has no thread for them.
 */
export const getConversationFacebookLinkRequest = z.object({
  workspaceId: zodBigintAsString(),
  conversationId: zodBigintAsString(),
})
export const getConversationFacebookLinkResponse = z.object({
  url: z.string().nullable(),
})

export const conversationHistoryLoadStates = [
  "running",
  "completed",
  "failed",
] as const
export const getConversationHistoryLoadRequest = z.object({
  workspaceId: zodBigintAsString(),
  jobId: z.string().min(1).max(200),
})
export const getConversationHistoryLoadResponse = z.object({
  state: z.enum(conversationHistoryLoadStates),
})

export const resumeInboxCoexistProgressResponse = z.object({
  success: z.literal(true),
})
export type ResumeInboxCoexistProgressResponse = z.infer<
  typeof resumeInboxCoexistProgressResponse
>
