import { zodBigintAsString } from "@chatbotx.io/utils"
import { coexistChannels } from "@chatbotx.io/utils/channel"
import { z } from "zod"

export const listInboxCoexistProgressRequest = z.object({
  workspaceId: zodBigintAsString(),
})
export type ListInboxCoexistProgressRequest = z.infer<
  typeof listInboxCoexistProgressRequest
>

export const inboxCoexistPhase = z.enum([
  "starting",
  "contacts",
  "messages",
  "waiting",
])
export type InboxCoexistPhase = z.infer<typeof inboxCoexistPhase>

export const inboxCoexistRunResource = z.object({
  id: zodBigintAsString(),
  channel: coexistChannels,
  status: z.enum(["init", "running", "waiting"]),
  phase: inboxCoexistPhase,
  importedContactCount: z.number(),
  importedMessageCount: z.number(),
  currentPageNumber: z.number().nullable(),
  currentStep: z.string().nullable(),
  currentError: z.string().nullable(),
  lastHeartbeatAt: z.coerce.date().nullable(),
})
export type InboxCoexistRunResource = z.infer<typeof inboxCoexistRunResource>

export const listInboxCoexistProgressResponse = z.object({
  runs: z.array(inboxCoexistRunResource),
})
export type ListInboxCoexistProgressResponse = z.infer<
  typeof listInboxCoexistProgressResponse
>
