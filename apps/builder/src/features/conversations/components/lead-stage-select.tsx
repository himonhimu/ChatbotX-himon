"use client"

import {
  type LeadStage,
  leadStages,
  resolveLeadStage,
} from "@chatbotx.io/database/partials"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@chatbotx.io/ui/components/ui/dropdown-menu"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { ChevronDownIcon, Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { toast } from "sonner"
import { useChatStore } from "@/features/chat/store/chat-store-provider"
import { setLeadStageAction } from "../actions/set-lead-stage.action"
import type { ConversationResource } from "../schema/resource"

const LEAD_STAGE_CLASS: Record<LeadStage, string> = {
  intake:
    "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-300",
  qualified:
    "border-green-200 bg-green-50 text-green-700 dark:border-green-900 dark:bg-green-950 dark:text-green-300",
  converted:
    "border-teal-200 bg-teal-50 text-teal-700 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-300",
  lost: "border-border bg-muted text-muted-foreground",
  notQualified: "border-border bg-muted text-muted-foreground",
}

export function LeadStageBadge({
  className,
  stage,
}: {
  className?: string
  stage: LeadStage
}) {
  const t = useTranslations()
  return (
    <Badge
      className={cn(
        "shrink-0 rounded-full font-medium",
        LEAD_STAGE_CLASS[stage],
        className,
      )}
      variant="outline"
    >
      {t(`fields.leadStage.stages.${stage}`)}
    </Badge>
  )
}

/**
 * Lead stage picker for one conversation. The stage lives only in this app;
 * it is not written back to Meta's Leads Centre.
 */
export function LeadStageSelect({
  conversation,
  workspaceId,
}: {
  conversation: ConversationResource
  workspaceId: string
}) {
  const t = useTranslations()
  const updateConversation = useChatStore((state) => state.updateConversation)
  const current = resolveLeadStage(conversation.additionalAttributes)

  const { execute, isExecuting } = useAction(
    setLeadStageAction.bind(null, workspaceId, conversation.id),
    {
      onSuccess: ({ input }) => {
        updateConversation(conversation.id, {
          additionalAttributes: {
            ...((conversation.additionalAttributes ?? {}) as Record<
              string,
              unknown
            >),
            leadStage: input.leadStage,
          },
        })
      },
      onError: () => {
        toast.error(t("fields.leadStage.updateFailed"))
      },
    },
  )

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={t("fields.leadStage.label")}
        className="flex shrink-0 items-center gap-1 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        disabled={isExecuting}
      >
        <LeadStageBadge stage={current} />
        {isExecuting ? (
          <Loader2Icon className="size-3.5 animate-spin" />
        ) : (
          <ChevronDownIcon className="size-3.5 text-muted-foreground" />
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DropdownMenuRadioGroup
          onValueChange={(value) => {
            if (value !== current) {
              execute({ leadStage: value as LeadStage })
            }
          }}
          value={current}
        >
          <DropdownMenuLabel>{t("fields.leadStage.label")}</DropdownMenuLabel>
          {leadStages.map((stage) => (
            <DropdownMenuRadioItem
              className="items-start gap-2"
              key={stage}
              value={stage}
            >
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="font-medium">
                  {t(`fields.leadStage.stages.${stage}`)}
                </span>
                <span className="whitespace-normal text-muted-foreground text-xs">
                  {t(`fields.leadStage.descriptions.${stage}`)}
                </span>
              </div>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
