import { coexistService } from "@chatbotx.io/business"
import { notFoundException } from "@chatbotx.io/business/errors"
import { workspaceAuthorizedMidddleware } from "@/middlewares/auth"
import { authorizedAPI } from "@/orpc"
import {
  resumeInboxCoexistProgressRequest,
  resumeInboxCoexistProgressResponse,
} from "../schema/action"
import {
  listInboxCoexistProgressRequest,
  listInboxCoexistProgressResponse,
} from "../schema/query"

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
