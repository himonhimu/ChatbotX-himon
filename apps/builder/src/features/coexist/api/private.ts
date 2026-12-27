import {
  coexistService,
  contactInboxService,
  conversationService,
  messengerIntegrationService,
} from "@chatbotx.io/business"
import { notFoundException } from "@chatbotx.io/business/errors"
import { findConversationByUser } from "@chatbotx.io/integration-messenger/apis/sync"
import {
  IntegrationJobAction,
  integrationQueue,
} from "@chatbotx.io/worker-config"
import z from "zod"
import { workspaceAuthorizedMidddleware } from "@/middlewares/auth"
import { authorizedAPI } from "@/orpc"
import {
  requireSyncHistoryAccess,
  resolveSyncHistoryAccess,
} from "../lib/access"
import {
  getConversationFacebookLinkRequest,
  getConversationFacebookLinkResponse,
  getConversationHistoryLoadRequest,
  getConversationHistoryLoadResponse,
  loadConversationHistoryRequest,
  loadConversationHistoryResponse,
  resumeInboxCoexistProgressRequest,
  resumeInboxCoexistProgressResponse,
} from "../schema/action"
import {
  listInboxCoexistProgressRequest,
  listInboxCoexistProgressResponse,
  listMessengerSyncTargetsRequest,
  listMessengerSyncTargetsResponse,
} from "../schema/query"

const CONVERSATION_HISTORY_JOB_PREFIX = "coexist-conv-"
/** How long a finished load stays readable for the polling client. */
const CONVERSATION_HISTORY_JOB_KEEP_SECONDS = 600

/** The slice of a Messenger integration's stored auth this file reads. */
const messengerAuthSchema = z.object({
  tokens: z.object({ accessToken: z.string() }),
  metadata: z.object({ version: z.string().optional() }).optional(),
})

/**
 * Graph returns the thread as a site-relative path. Anything else is dropped:
 * the value is opened in the operator's browser, so it must stay on
 * facebook.com.
 */
const FACEBOOK_INBOX_PATH_RE = /^\/\d+\/inbox\/\d+\/?(\?[\w=&-]*)?$/
const toFacebookInboxUrl = (link: string | undefined): string | null =>
  link && FACEBOOK_INBOX_PATH_RE.test(link)
    ? `https://www.facebook.com${link}`
    : null

export const coexistAuthenticatedAPI = {
  listInboxCoexistProgressAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/coexist/inbox-progress",
      summary: "List live coexist history-import progress for the inbox",
      tags: ["Integrations"],
    })
    .input(listInboxCoexistProgressRequest)
    .output(listInboxCoexistProgressResponse)
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .handler(async ({ input }) => ({
      runs: await coexistService.listLiveInboxProgress({
        workspaceId: input.workspaceId,
      }),
    })),

  listMessengerSyncTargetsAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/coexist/messenger-sync-targets",
      summary: "List connected Messenger Pages a history sync can start for",
      tags: ["Integrations"],
    })
    .input(listMessengerSyncTargetsRequest)
    .output(listMessengerSyncTargetsResponse)
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .handler(async ({ input }) => {
      // Nothing to pick from without the permission: the inbox hides its
      // "Sync history" button when this list is empty.
      if (!(await resolveSyncHistoryAccess(input.workspaceId))) {
        return { pages: [] }
      }
      const integrations = await messengerIntegrationService.findByWorkspaceId(
        input.workspaceId,
      )
      // Explicit projection — the row also carries the Page access token.
      return {
        pages: integrations.map((integration) => ({
          integrationId: integration.id,
          name: integration.name,
          aiReadsSyncedHistory: integration.coexistAiReadsSyncedHistory,
        })),
      }
    }),

  loadConversationHistoryAuthenticatedAPI: authorizedAPI
    .route({
      method: "POST",
      path: "/workspaces/{workspaceId}/coexist/conversations/{conversationId}/load-history",
      summary: "Load one Messenger conversation's history on demand",
      tags: ["Integrations"],
    })
    .input(loadConversationHistoryRequest)
    .output(loadConversationHistoryResponse)
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .handler(async ({ input }) => {
      const { workspaceId, conversationId } = input
      const conversation = await conversationService.findByUncached({
        where: { id: conversationId, workspaceId },
      })
      if (!conversation) {
        throw notFoundException("Conversation not found")
      }

      // A fresh id per request: a finished job is kept briefly so the caller
      // can read its outcome, and a reused id would dedup against it.
      const jobId = `${CONVERSATION_HISTORY_JOB_PREFIX}${conversationId}-${Date.now()}`
      await integrationQueue.add(
        IntegrationJobAction.coexistMessengerConversationSync,
        {
          type: IntegrationJobAction.coexistMessengerConversationSync,
          data: { workspaceId, conversationId },
        },
        {
          jobId,
          attempts: 1,
          removeOnComplete: { age: CONVERSATION_HISTORY_JOB_KEEP_SECONDS },
          removeOnFail: { age: CONVERSATION_HISTORY_JOB_KEEP_SECONDS },
        },
      )
      return { jobId }
    }),

  getConversationFacebookLinkAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/coexist/conversations/{conversationId}/facebook-link",
      summary:
        "Link to a Messenger contact's thread in the Page's Facebook inbox",
      tags: ["Integrations"],
    })
    .input(getConversationFacebookLinkRequest)
    .output(getConversationFacebookLinkResponse)
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .handler(async ({ input }) => {
      const { workspaceId, conversationId } = input
      const conversation = await conversationService.findByUncached({
        where: { id: conversationId, workspaceId },
      })
      if (!conversation) {
        throw notFoundException("Conversation not found")
      }

      // A contact can sit in several inboxes; pick the one a connected
      // Messenger Page owns.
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
        throw notFoundException(
          "Conversation is not on a connected Messenger Page",
        )
      }

      const auth = messengerAuthSchema.parse(integration.auth)
      const { conversation: thread } = await findConversationByUser({
        pageId: integration.pageId,
        accessToken: auth.tokens.accessToken,
        version: auth.metadata?.version,
        userId: contactInbox.sourceId,
      })
      return { url: toFacebookInboxUrl(thread?.link) }
    }),

  getConversationHistoryLoadAuthenticatedAPI: authorizedAPI
    .route({
      method: "GET",
      path: "/workspaces/{workspaceId}/coexist/conversation-history-loads/{jobId}",
      summary: "Read the state of an on-demand conversation history load",
      tags: ["Integrations"],
    })
    .input(getConversationHistoryLoadRequest)
    .output(getConversationHistoryLoadResponse)
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .handler(async ({ input }) => {
      const job = input.jobId.startsWith(CONVERSATION_HISTORY_JOB_PREFIX)
        ? await integrationQueue.getJob(input.jobId)
        : undefined
      // Scoped to the caller's workspace: a job id is guessable, so another
      // workspace's load must read as "not found", never as its real state.
      if (
        !job ||
        job.data.type !==
          IntegrationJobAction.coexistMessengerConversationSync ||
        job.data.data.workspaceId !== input.workspaceId
      ) {
        throw notFoundException("History load not found")
      }
      const state = await job.getState()
      if (state === "completed") {
        return { state: "completed" as const }
      }
      if (state === "failed") {
        return { state: "failed" as const }
      }
      return { state: "running" as const }
    }),

  resumeInboxCoexistProgressAuthenticatedAPI: authorizedAPI
    .route({
      method: "POST",
      path: "/workspaces/{workspaceId}/coexist/inbox-progress/{runId}/resume",
      summary: "Force-resume a stalled coexist history import",
      tags: ["Integrations"],
    })
    .input(resumeInboxCoexistProgressRequest)
    .output(resumeInboxCoexistProgressResponse)
    .use(workspaceAuthorizedMidddleware, (input) => input.workspaceId)
    .handler(async ({ input }) => {
      await requireSyncHistoryAccess(input.workspaceId)
      const result = await coexistService.resumeStaleInboxRun({
        workspaceId: input.workspaceId,
        runId: input.runId,
      })
      if (!result.success) {
        throw notFoundException("Coexist run not found")
      }
      return { success: true as const }
    }),
}
