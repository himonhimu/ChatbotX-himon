"use client"

import { Skeleton } from "@chatbotx.io/ui/components/ui/skeleton"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { formatDistanceToNowStrict } from "date-fns"
import { useTranslations } from "next-intl"
import { type ReactNode, useEffect, useState } from "react"
import { toast } from "sonner"
import { useDebounce } from "use-debounce"
import { client } from "@/lib/orpc/orpc"
import { useChatStore } from "../../chat/store/chat-store-provider"
import { useSenderLabel } from "../../messages/lib/use-sender-label"
import { useConversationIdParam } from "../hooks/use-conversation-id-param"
import type { MessageSearchHit } from "../schema/query"

const MIN_KEYWORD = 2
const SEARCH_DELAY_MS = 400

/** The excerpt with every occurrence of the keyword marked. */
function markMatches(excerpt: string, keyword: string): ReactNode {
  const needle = keyword.toLowerCase()
  const haystack = excerpt.toLowerCase()
  const parts: ReactNode[] = []
  let from = 0
  while (from < excerpt.length) {
    const at = haystack.indexOf(needle, from)
    if (at < 0) {
      break
    }
    if (at > from) {
      parts.push(excerpt.slice(from, at))
    }
    parts.push(
      <mark
        className="rounded-sm bg-amber-200 px-0.5 text-foreground dark:bg-amber-500/40"
        key={at}
      >
        {excerpt.slice(at, at + needle.length)}
      </mark>,
    )
    from = at + needle.length
  }
  parts.push(excerpt.slice(from))
  return parts
}

/**
 * Messages whose text matches the inbox search, shown above the chats that
 * match by contact. Picking one opens its chat at that message.
 */
export function MessageSearchResults({
  workspaceId,
  keyword,
  inboxId,
}: {
  workspaceId: string
  keyword: string
  inboxId?: string
}) {
  const t = useTranslations("messages.search")
  const senderLabel = useSenderLabel()
  const conversationIdParam = useConversationIdParam()
  const openConversationAtMessage = useChatStore(
    (state) => state.openConversationAtMessage,
  )
  const [debounced] = useDebounce(keyword.trim(), SEARCH_DELAY_MS)
  const [hits, setHits] = useState<MessageSearchHit[] | null>(null)
  const [failed, setFailed] = useState(false)
  const active = debounced.length >= MIN_KEYWORD

  useEffect(() => {
    if (!active) {
      setHits(null)
      return
    }
    let stale = false
    setHits(null)
    setFailed(false)
    client.conversationsAPI
      .searchMessagesAuthenticatedAPI({
        workspaceId,
        keyword: debounced,
        inboxId: inboxId as MessageSearchInboxId,
      })
      .then((response) => {
        if (!stale) {
          setHits(response.data)
        }
      })
      .catch(() => {
        if (!stale) {
          setHits([])
          setFailed(true)
        }
      })
    return () => {
      stale = true
    }
  }, [active, debounced, inboxId, workspaceId])

  if (!active) {
    return null
  }

  return (
    <section className="mb-2 flex max-h-[45%] shrink-0 flex-col rounded-md border">
      <h3 className="flex items-center justify-between border-b px-3 py-1.5 font-medium text-muted-foreground text-xs">
        <span>{t("title")}</span>
        {hits && hits.length > 0 && <span>{hits.length}</span>}
      </h3>
      <div className="min-h-0 overflow-y-auto">
        {hits === null && (
          <div className="space-y-2 px-3 py-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-4 w-full" />
          </div>
        )}
        {hits?.length === 0 && (
          <p className="px-3 py-2 text-muted-foreground text-xs">
            {failed ? t("failed") : t("empty")}
          </p>
        )}
        {hits?.map((hit) => (
          <button
            className={cn(
              "flex w-full flex-col gap-0.5 border-b px-3 py-2 text-start last:border-b-0",
              "hover:bg-zinc-200 focus-visible:bg-zinc-200 focus-visible:outline-none dark:focus-visible:bg-muted dark:hover:bg-muted",
            )}
            key={hit.id}
            onClick={() => {
              conversationIdParam.set(hit.conversationId)
              openConversationAtMessage(workspaceId, {
                conversationId: hit.conversationId,
                id: hit.id,
                createdAt: hit.createdAt,
              }).catch(() => {
                toast.error(t("openFailed"))
              })
            }}
            type="button"
          >
            <span className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate font-medium">
                {hit.contactName || t("unknownContact")}
              </span>
              <span className="shrink-0 text-neutral-400 text-xs">
                {formatDistanceToNowStrict(hit.createdAt)}
              </span>
            </span>
            <span className="line-clamp-2 text-muted-foreground text-xs">
              <span className="font-medium">{senderLabel(hit)}: </span>
              {markMatches(hit.excerpt, debounced)}
            </span>
          </button>
        ))}
      </div>
    </section>
  )
}

type MessageSearchInboxId = Parameters<
  typeof client.conversationsAPI.searchMessagesAuthenticatedAPI
>[0]["inboxId"]
