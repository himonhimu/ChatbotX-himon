"use client"

import { useQuery } from "@tanstack/react-query"
import { ExternalLinkIcon, MegaphoneIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { useChatStore } from "@/features/chat/store/chat-store-provider"
import { orpc } from "@/lib/orpc/query"

type AdPreviewCardProps = {
  workspaceId: string
  conversationId: string
}

const AD_PREVIEW_STALE_MS = 10 * 60 * 1000

/**
 * "Opened from an ad" strip above a chat: the ad's picture, title and text,
 * with a link to the ad. Renders nothing while loading or without an ad.
 */
export function AdPreviewCard({
  workspaceId,
  conversationId,
}: AdPreviewCardProps) {
  const t = useTranslations("messages.adPreview")
  const [expanded, setExpanded] = useState(false)
  // The list already knows which chats came from an ad: ask only for those.
  const fromAd = useChatStore((state) =>
    Boolean(
      state.conversations
        .find((conversation) => conversation.id === conversationId)
        ?.contactInboxes?.some(
          (contactInbox) => contactInbox.adReferral != null,
        ),
    ),
  )
  const { data } = useQuery(
    orpc.conversationsAPI.getAdPreviewAuthenticatedAPI.queryOptions({
      input: { workspaceId, id: conversationId },
      enabled: fromAd,
      staleTime: AD_PREVIEW_STALE_MS,
      retry: false,
    }),
  )
  const ad = data?.data
  if (!(fromAd && ad)) {
    return null
  }

  return (
    <div className="flex shrink-0 items-start gap-3 border-b bg-muted/40 px-3 py-2">
      {ad.imageUrl ? (
        // biome-ignore lint/performance/noImgElement: the ad's picture, served by Facebook, not an optimizable static asset
        <img
          alt=""
          className="size-12 shrink-0 rounded-md border object-cover"
          height={48}
          loading="lazy"
          referrerPolicy="no-referrer"
          src={ad.imageUrl}
          width={48}
        />
      ) : (
        <span className="flex size-12 shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground">
          <MegaphoneIcon aria-hidden="true" className="size-5" />
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-[11px] text-primary uppercase tracking-wide">
          {t("label")}
        </p>
        {ad.title && (
          <p className="truncate font-medium text-sm" dir="auto">
            {ad.title}
          </p>
        )}
        {ad.text && (
          <button
            aria-expanded={expanded}
            className="block w-full text-start"
            onClick={() => setExpanded((open) => !open)}
            title={t(expanded ? "showLess" : "showMore")}
            type="button"
          >
            <span
              className={
                expanded
                  ? "block max-h-48 overflow-y-auto whitespace-pre-line text-muted-foreground text-xs"
                  : "line-clamp-2 text-muted-foreground text-xs"
              }
              dir="auto"
            >
              {ad.text}
            </span>
          </button>
        )}
      </div>
      {ad.link && (
        <a
          aria-label={t("open")}
          className="shrink-0 rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-foreground"
          href={ad.link}
          rel="noopener noreferrer"
          target="_blank"
          title={t("open")}
        >
          <ExternalLinkIcon aria-hidden="true" className="size-4" />
        </a>
      )}
    </div>
  )
}
