import { ORDER_EXCLUSION_NOTE_MAX } from "@chatbotx.io/business"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

export const excludeOrderRequest = z.object({
  workspaceId: zodBigintAsString(),
  messageId: zodBigintAsString(),
  note: z.string().trim().min(1).max(ORDER_EXCLUSION_NOTE_MAX),
})
export type ExcludeOrderRequest = z.infer<typeof excludeOrderRequest>

export const restoreOrderRequest = z.object({
  workspaceId: zodBigintAsString(),
  messageId: zodBigintAsString(),
})

export type OrderExclusionActionResult = { error?: "notAllowed" }
