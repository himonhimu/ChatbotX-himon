import type { InboxCoexistRunResource } from "../schema/query"

export const buildInboxCoexistDiagnostic = (
  run: InboxCoexistRunResource,
  staleMinutes: number,
  header: string,
): string => {
  const heartbeat =
    run.lastHeartbeatAt == null
      ? "none"
      : new Date(run.lastHeartbeatAt).toISOString()
  return [
    header,
    `channel: ${run.channel}`,
    `runId: ${run.id}`,
    `status: ${run.status}`,
    `phase: ${run.phase}`,
    `contacts: ${run.importedContactCount}`,
    `messages: ${run.importedMessageCount}`,
    `page: ${run.currentPageNumber ?? "none"}`,
    `step: ${run.currentStep ?? "none"}`,
    `error: ${run.currentError ?? "none"}`,
    `heartbeat: ${heartbeat}`,
    `staleMinutes: ${staleMinutes}`,
  ].join("\n")
}
