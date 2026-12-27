"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@chatbotx.io/ui/components/ui/popover"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { Loader2Icon, SmilePlusIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { MESSAGE_REACTION_EMOJIS } from "../schema/mutation"

export type MessageReactionEmoji = (typeof MESSAGE_REACTION_EMOJIS)[number]

type MessageReactionPickerProps = {
  /** The Page's current reaction on this message, if any. */
  current?: string
  isPending?: boolean
  /** `null` removes the current reaction. */
  onReact: (emoji: MessageReactionEmoji | null) => void
}

/**
 * Hover button on a contact's message that opens the reaction row. Picking
 * the emoji already on the message removes it, as in Messenger.
 */
export function MessageReactionPicker({
  current,
  isPending = false,
  onReact,
}: MessageReactionPickerProps) {
  const t = useTranslations("messages")
  const [open, setOpen] = useState(false)

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger
        render={
          <Button
            aria-label={t("react")}
            className={cn(
              "self-center opacity-0 transition-opacity group-hover:opacity-100",
              (open || isPending) && "opacity-100",
            )}
            disabled={isPending}
            size="icon"
            title={t("react")}
            type="button"
            variant="ghost"
          >
            {isPending ? (
              <Loader2Icon className="size-4 animate-spin" />
            ) : (
              <SmilePlusIcon className="size-4" />
            )}
          </Button>
        }
      />
      <PopoverContent
        className="flex w-auto gap-0.5 rounded-full p-1"
        side="top"
      >
        {MESSAGE_REACTION_EMOJIS.map((emoji) => (
          <button
            aria-label={emoji === current ? t("removeReaction") : emoji}
            aria-pressed={emoji === current}
            className={cn(
              "flex size-8 items-center justify-center rounded-full text-lg transition-transform hover:scale-125 hover:bg-muted",
              emoji === current && "bg-muted",
            )}
            key={emoji}
            onClick={() => {
              setOpen(false)
              onReact(emoji === current ? null : emoji)
            }}
            title={emoji === current ? t("removeReaction") : undefined}
            type="button"
          >
            {emoji}
          </button>
        ))}
      </PopoverContent>
    </Popover>
  )
}
