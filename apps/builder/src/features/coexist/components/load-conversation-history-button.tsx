"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import { useMutation, useQuery } from "@tanstack/react-query"
import { HistoryIcon, Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"
import { toast } from "sonner"
import { useChatStore } from "@/features/chat/store/chat-store-provider"
import { client } from "@/lib/orpc/orpc"
import { orpc } from "@/lib/orpc/query"

const POLL_MS = 1500
/** Matches `MessageList`'s page size, so the refetch lands the same first page. */
const MESSAGE_PAGE_SIZE = 20

type LoadConversationHistoryButtonProps = {
  workspaceId: string
  conversationId: string
}

/**
 * The inbox thread's "Load conversation history" button: asks the worker to
 * pull this one Messenger conversation's history, shows a spinner while the
 * job runs, then refetches the thread. Renders nothing unless the conversation
 * sits on a Messenger inbox; the caller keys it by conversation.
 */
export function LoadConversationHistoryButton({
  workspaceId,
  conversationId,
}: LoadConversationHistoryButtonProps) {
  const t = useTranslations("coexist.inbox")
  const reloadMessages = useChatStore((state) => state.reloadMessages)
  const isMessenger = useChatStore((state) =>
    state.conversations
      .find((conversation) => conversation.id === conversationId)
      ?.contactInboxes?.some(
        (contactInbox) => contactInbox.channel === "messenger",
      ),
  )
  const [jobId, setJobId] = useState<string | null>(null)

  const startMutation = useMutation({
    mutationFn: () =>
      client.coexistAPIs.loadConversationHistoryAuthenticatedAPI({
        workspaceId,
        conversationId,
      }),
    onSuccess: (data) => setJobId(data.jobId),
    onError: () => {
      toast.error(t("conversationHistoryFailed"))
    },
  })

  const { data: load, isError: isPollError } = useQuery(
    orpc.coexistAPIs.getConversationHistoryLoadAuthenticatedAPI.queryOptions({
      input: { workspaceId, jobId: jobId ?? "" },
      enabled: jobId !== null,
      refetchInterval: (query) =>
        query.state.data?.state === "running" || !query.state.data
          ? POLL_MS
          : false,
      retry: false,
    }),
  )

  const state = load?.state
  useEffect(() => {
    if (jobId === null) {
      return
    }
    if (state === "completed") {
      setJobId(null)
      toast.success(t("conversationHistoryLoaded"))
      reloadMessages(workspaceId, MESSAGE_PAGE_SIZE).catch(() => {
        toast.error(t("conversationHistoryFailed"))
      })
    } else if (state === "failed" || isPollError) {
      setJobId(null)
      toast.error(t("conversationHistoryFailed"))
    }
  }, [isPollError, jobId, reloadMessages, state, t, workspaceId])

  const isLoading = startMutation.isPending || jobId !== null

  if (!isMessenger) {
    return null
  }

  return (
    <Button
      aria-busy={isLoading}
      disabled={isLoading}
      onClick={() => startMutation.mutate()}
      size="sm"
      type="button"
      variant="ghost"
    >
      {isLoading ? (
        <Loader2Icon aria-hidden="true" className="animate-spin" />
      ) : (
        <HistoryIcon aria-hidden="true" />
      )}
      {isLoading
        ? t("loadingConversationHistory")
        : t("loadConversationHistory")}
    </Button>
  )
}
