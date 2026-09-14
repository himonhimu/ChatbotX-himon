import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

export const resumeInboxCoexistProgressRequest = z.object({
  workspaceId: zodBigintAsString(),
  runId: zodBigintAsString(),
})
export type ResumeInboxCoexistProgressRequest = z.infer<
  typeof resumeInboxCoexistProgressRequest
>

export const resumeInboxCoexistProgressResponse = z.object({
  success: z.literal(true),
})
export type ResumeInboxCoexistProgressResponse = z.infer<
  typeof resumeInboxCoexistProgressResponse
>
