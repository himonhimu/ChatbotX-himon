"use client"

import { Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useChatStore } from "@/features/chat/store/chat-store-provider"
import { useSendClock } from "../hooks/use-send-clock"
import { hasSending, sendProgress } from "../lib/send-progress"

/**
 * One line above the composer while the open chat still has messages on their
 * way out: how many of this run are sent and how many are still waiting.
 */
export const SendProgressBar = () => {
  const t = useTranslations("messages.sendProgress")
  const messages = useChatStore((state) => state.messages)
  const now = useSendClock(hasSending(messages, Date.now()))
  const progress = sendProgress(messages, now)
  if (!progress) {
    return null
  }

  return (
    <div
      aria-live="polite"
      className="flex items-center gap-2 border-t bg-muted/50 px-4 py-1.5 text-muted-foreground text-xs"
      role="status"
    >
      <Loader2Icon aria-hidden className="size-3.5 flex-none animate-spin" />
      <span>
        {t("summary", {
          sent: progress.sent,
          total: progress.total,
          waiting: progress.waiting,
        })}
        {progress.failed > 0 && ` · ${t("failed", { count: progress.failed })}`}
      </span>
    </div>
  )
}
