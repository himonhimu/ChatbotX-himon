import { z } from "zod"

/**
 * Shared request/response contract for the three coexist oRPC routes
 * (`integration-messenger`, `integration-instagram`, `integration-whatsapp`).
 * Coexist semantics stay unchanged (plan §2.9) — this file only removes the
 * three near-identical schema copies. The response keeps Instagram's
 * optional `runId` since Messenger/WhatsApp simply omit it.
 */

/** Bounds for the "last N conversations" sync scope. */
export const COEXIST_SYNC_MIN_CONVERSATIONS = 1
export const COEXIST_SYNC_MAX_CONVERSATIONS = 5000
export const COEXIST_SYNC_DEFAULT_CONVERSATIONS = 50

export const coexistSyncModes = ["all", "recent", "since"] as const
export type CoexistSyncMode = (typeof coexistSyncModes)[number]

/**
 * How much history a coexist run imports. Only the Messenger route honours
 * it today — Instagram and WhatsApp accept the field and ignore it.
 *  - `all`    — the full history (the default when the field is omitted);
 *  - `recent` — the N most recently updated conversations;
 *  - `since`  — conversations and messages from `since` onwards.
 */
export const coexistSyncScopeSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("all") }),
  z.object({
    mode: z.literal("recent"),
    conversationLimit: z
      .number()
      .int()
      .min(COEXIST_SYNC_MIN_CONVERSATIONS)
      .max(COEXIST_SYNC_MAX_CONVERSATIONS),
  }),
  z.object({
    mode: z.literal("since"),
    since: z.coerce.date().refine((value) => value.getTime() < Date.now(), {
      message: "Sync-from date must be in the past.",
    }),
  }),
])
export type CoexistSyncScope = z.infer<typeof coexistSyncScopeSchema>

export const setCoexistRequestSchema = z.object({
  workspaceId: z.string(),
  integrationId: z.string(),
  enabled: z.boolean(),
  aiReadsSyncedHistory: z.boolean().optional().default(false),
  syncScope: coexistSyncScopeSchema.optional(),
})
export const setCoexistResponseSchema = z.discriminatedUnion("success", [
  z.object({ success: z.literal(true), runId: z.string().optional() }),
  z.object({
    success: z.literal(false),
    reason: z.string().optional(),
    msg: z.string().optional(),
  }),
])
export type SetCoexistResponse = z.infer<typeof setCoexistResponseSchema>
