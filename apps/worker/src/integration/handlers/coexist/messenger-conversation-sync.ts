import {
  contactInboxService,
  conversationService,
  messengerIntegrationService,
  workspaceService,
} from "@chatbotx.io/business"
import { findConversationByUser } from "@chatbotx.io/integration-messenger/apis/sync"
import {
  IntegrationJobAction,
  type IntegrationJobCoexistMessengerConversationSync,
  integrationQueue,
} from "@chatbotx.io/worker-config"
import { logger } from "../../../lib/logger"
import {
  applyCoexistActivityUpdates,
  bulkImportMessages,
  createHistoricalIdFactory,
  maxNumericId,
} from "./bulk-historical-import"
import {
  fetchConvMessages,
  messengerAuthSchema,
  STORE_WINDOW_MS,
  withInlineRetry,
} from "./messenger-helpers"

/** Stands in for `CoexistSyncRun.id` in the importer's log lines. */
const logRunId = (conversationId: string) => `conversation-${conversationId}`

/**
 * Loads one Messenger conversation's history on demand — the inbox's "Load
 * conversation history" button. Resolves the contact's Messenger identity,
 * asks Graph for that one thread (`user_id` filter, no `/conversations`
 * walk) and imports its messages through the same importer the full sync
 * uses, so re-running it is idempotent (`Message_(contactInboxId,
 * sourceId)_key`).
 *
 * Throws on anything that prevents the load: the job runs with one attempt
 * and the builder reports its `failed` state back to the operator.
 */
export const coexistMessengerConversationSync = async (
  data: IntegrationJobCoexistMessengerConversationSync["data"],
): Promise<void> => {
  const { workspaceId, conversationId } = data

  const conversation = await conversationService.findByUncached({
    where: { id: conversationId, workspaceId },
  })
  if (!conversation) {
    throw new Error("Conversation not found")
  }

  // A contact can sit in several inboxes; pick the one a connected Messenger
  // Page owns.
  const [contactInboxes, integrations] = await Promise.all([
    contactInboxService.listByContactIdUncached({
      workspaceId,
      contactId: conversation.contactId,
    }),
    messengerIntegrationService.findByWorkspaceId(workspaceId),
  ])
  const integrationByInboxId = new Map(
    integrations.map((integration) => [integration.inboxId, integration]),
  )
  const contactInbox = contactInboxes.find((candidate) =>
    integrationByInboxId.has(candidate.inboxId),
  )
  const integration = contactInbox
    ? integrationByInboxId.get(contactInbox.inboxId)
    : undefined
  if (!(contactInbox && integration)) {
    throw new Error("Conversation is not on a connected Messenger Page")
  }

  const parsedAuth = messengerAuthSchema.safeParse(integration.auth)
  if (!parsedAuth.success) {
    throw new Error(`Messenger auth invalid: ${parsedAuth.error.message}`)
  }
  const accessToken = parsedAuth.data.tokens.accessToken
  const version = parsedAuth.data.metadata?.version
  const { pageId } = integration

  const { conversation: thread } = await withInlineRetry(() =>
    findConversationByUser({
      pageId,
      accessToken,
      version,
      userId: contactInbox.sourceId,
    }),
  )
  if (!thread) {
    logger.info(
      { conversationId, integrationId: integration.id },
      "[coexist] Messenger has no thread for this contact — nothing to load",
    )
    return
  }

  const workspace = await workspaceService.find({ where: { id: workspaceId } })
  const threadTime = thread.updated_time ? new Date(thread.updated_time) : null
  const cutoff = new Date(
    (threadTime?.getTime() ?? Date.now()) - STORE_WINDOW_MS,
  )
  const idFactory = createHistoricalIdFactory()

  let imported = 0
  let newest: Date | null = null
  let oldest: Date | null = null
  let newestIncoming: Date | null = null
  let newestMessageId: string | null = null
  const attachmentIds: string[] = []

  await fetchConvMessages({
    conversationId: thread.id,
    accessToken,
    version,
    cutoff,
    // No prior-run boundary: an on-demand load takes the whole window and
    // relies on the unique key to skip what is already stored.
    ceiling: null,
    pageId,
    defaultCountry: workspace?.targetCountry ?? null,
    // One thread is a handful of Graph calls — no adaptive throttling.
    applyBucThrottle: () => undefined,
    respectPause: () => Promise.resolve(),
    onPage: async (pageMessages, pageDiscovered) => {
      const result = await bulkImportMessages({
        workspaceId,
        runId: logRunId(conversationId),
        contactInboxId: contactInbox.id,
        contactId: conversation.contactId,
        conversationId,
        messages: pageMessages,
        contactEnrichment: pageDiscovered,
        idFactory,
      })
      imported += result.importedMessages
      attachmentIds.push(...result.insertedAttachmentIds)
      if (
        result.newestMessageAt &&
        (!newest || newest < result.newestMessageAt)
      ) {
        newest = result.newestMessageAt
      }
      if (
        result.oldestMessageAt &&
        (!oldest || oldest > result.oldestMessageAt)
      ) {
        oldest = result.oldestMessageAt
      }
      if (
        result.newestIncomingMessageAt &&
        (!newestIncoming || newestIncoming < result.newestIncomingMessageAt)
      ) {
        newestIncoming = result.newestIncomingMessageAt
      }
      newestMessageId = maxNumericId(newestMessageId, result.newestMessageId)
    },
  })

  // Same rule as the full sync: unless the Page opted in, the AI must not
  // treat imported history as fresh context.
  const aiMarkerMessageId = integration.coexistAiReadsSyncedHistory
    ? null
    : newestMessageId
  if (newest || aiMarkerMessageId) {
    await applyCoexistActivityUpdates(
      [
        {
          contactInboxId: contactInbox.id,
          contactId: conversation.contactId,
          conversationId,
          newestMessageAt: newest,
          oldestMessageAt: oldest ?? newest,
          newestIncomingMessageAt: newestIncoming,
          aiMarkerMessageId,
        },
      ],
      { workspaceId },
    )
  }

  if (attachmentIds.length > 0) {
    try {
      await integrationQueue.addBulk(
        attachmentIds.map((attachmentId) => ({
          name: IntegrationJobAction.coexistAttachmentDownload,
          data: {
            type: IntegrationJobAction.coexistAttachmentDownload,
            data: {
              attachmentId,
              workspaceId,
              channel: "messenger" as const,
              integrationId: integration.id,
            },
          },
          opts: {
            jobId: `att-${attachmentId}`,
            attempts: 5,
            backoff: { type: "exponential", delay: 30_000 },
            removeOnComplete: true,
            removeOnFail: { count: 100 },
          },
        })),
      )
    } catch (error) {
      logger.error(
        { err: error, conversationId, count: attachmentIds.length },
        "[coexist] Messenger attachment download enqueue failed — bytes left as pending",
      )
    }
  }

  logger.info(
    { conversationId, integrationId: integration.id, imported },
    "[coexist] Messenger conversation history loaded",
  )
}
