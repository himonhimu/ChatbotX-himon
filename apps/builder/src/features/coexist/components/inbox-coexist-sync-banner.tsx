"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import type { CoexistChannel } from "@chatbotx.io/utils/channel"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { CopyIcon, Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { useClipboard } from "@/hooks/use-clipboard"
import { client } from "@/lib/orpc/orpc"
import { orpc } from "@/lib/orpc/query"
import { buildInboxCoexistDiagnostic } from "../lib/inbox-coexist-diagnostic"
import type {
  InboxCoexistPhase,
  InboxCoexistRunResource,
} from "../schema/query"

const LIVE_POLL_MS = 4000
const IDLE_POLL_MS = 15_000
const STALE_AFTER_MS = 2 * 60 * 1000

const phaseKeyByPhase = {
  starting: "phase.starting",
  contacts: "phase.contacts",
  messages: "phase.messages",
  waiting: "phase.waiting",
} as const satisfies Record<InboxCoexistPhase, string>

const channelKeyByChannel = {
  messenger: "channel.messenger",
  instagram: "channel.instagram",
  whatsapp: "channel.whatsapp",
} as const satisfies Record<CoexistChannel, string>

type InboxCoexistSyncBannerProps = {
  // False for members without the sync permission: progress only.
  canResume?: boolean
  workspaceId: string
}

export const InboxCoexistSyncBanner = ({
  canResume = true,
  workspaceId,
}: InboxCoexistSyncBannerProps) => {
  const { data } = useQuery(
    orpc.coexistAPIs.listInboxCoexistProgressAuthenticatedAPI.queryOptions({
      input: { workspaceId },
      refetchInterval: (query) =>
        (query.state.data?.runs.length ?? 1) > 0 ? LIVE_POLL_MS : IDLE_POLL_MS,
    }),
  )

  const runs = data?.runs ?? []
  if (runs.length === 0) {
    return null
  }

  return (
    <div
      aria-busy="true"
      aria-live="polite"
      className="shrink-0 space-y-2 px-3 pt-3"
      role="status"
    >
      {runs.map((run) => (
        <InboxCoexistSyncRunRow
          canResume={canResume}
          key={run.id}
          run={run}
          workspaceId={workspaceId}
        />
      ))}
    </div>
  )
}

const InboxCoexistSyncRunRow = ({
  canResume,
  run,
  workspaceId,
}: {
  canResume: boolean
  run: InboxCoexistRunResource
  workspaceId: string
}) => {
  const t = useTranslations("coexist.inbox")
  const { handleCopy } = useClipboard()
  const queryClient = useQueryClient()
  const resumeMutation = useMutation({
    mutationFn: () =>
      client.coexistAPIs.resumeInboxCoexistProgressAuthenticatedAPI({
        workspaceId,
        runId: run.id,
      }),
    onSuccess: async () => {
      toast.success(t("resumeStarted"))
      await queryClient.invalidateQueries({
        queryKey: orpc.coexistAPIs.listInboxCoexistProgressAuthenticatedAPI.key(
          { input: { workspaceId } },
        ),
      })
    },
    onError: () => {
      toast.error(t("resumeFailed"))
    },
  })
  const handleResume = () => {
    resumeMutation.mutate()
  }

  const counts = t("counts", {
    contacts: run.importedContactCount,
    messages: run.importedMessageCount,
  })
  const detail =
    run.currentPageNumber == null
      ? counts
      : `${counts} · ${t("page", { page: run.currentPageNumber })}`
  const heartbeatMs =
    run.lastHeartbeatAt == null ? null : new Date(run.lastHeartbeatAt).getTime()
  const staleMinutes =
    heartbeatMs == null ? 0 : Math.floor((Date.now() - heartbeatMs) / 60_000)
  const isStale =
    heartbeatMs != null && Date.now() - heartbeatMs >= STALE_AFTER_MS
  const errorText = run.currentError ?? run.currentStep
  const handleCopyDetails = async () => {
    await handleCopy(
      buildInboxCoexistDiagnostic(
        run,
        Math.max(staleMinutes, isStale ? 2 : 0),
        t("diagnosticHeader"),
      ),
    )
  }

  return (
    <div className="flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2">
      <Loader2Icon
        aria-hidden="true"
        className="mt-0.5 size-4 shrink-0 animate-spin"
      />
      <div className="min-w-0 space-y-1">
        <p className="font-medium text-sm">
          {t(channelKeyByChannel[run.channel])} —{" "}
          {t(phaseKeyByPhase[run.phase])}
        </p>
        <p className="text-muted-foreground text-xs">{detail}</p>
        {run.currentError && !isStale ? (
          <p className="text-muted-foreground text-xs">{run.currentError}</p>
        ) : null}
        {isStale ? (
          <div className="space-y-1.5">
            <p className="text-destructive text-xs">
              {t("stale", { minutes: Math.max(staleMinutes, 2) })}
            </p>
            <p className="text-muted-foreground text-xs">{t("stalledHint")}</p>
            {errorText ? (
              <pre className="max-h-24 overflow-auto whitespace-pre-wrap break-all rounded-md border bg-background px-2 py-1.5 font-mono text-destructive text-xs">
                {errorText}
              </pre>
            ) : (
              <p className="text-destructive text-xs">{t("stalledUnknown")}</p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                aria-label={t("copyDetails")}
                onClick={handleCopyDetails}
                size="sm"
                type="button"
                variant="outline"
              >
                <CopyIcon aria-hidden="true" className="size-3.5" />
                {t("copyDetails")}
              </Button>
              {canResume && (
                <Button
                  aria-label={t("resume")}
                  disabled={resumeMutation.isPending}
                  onClick={handleResume}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  {resumeMutation.isPending ? (
                    <Loader2Icon aria-hidden="true" className="animate-spin" />
                  ) : null}
                  {t("resume")}
                </Button>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
