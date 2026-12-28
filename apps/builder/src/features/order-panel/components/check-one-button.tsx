"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import { Loader2Icon, SearchCheckIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { toast } from "sonner"
import { checkOnePanelOrderAction } from "../actions/order-panel.actions"
import type { CheckOnePanelOrderResult } from "../schema"

type CheckOneButtonProps = {
  from: string
  to: string
  // Omitted on the platform admin report.
  workspaceId?: string
  messageId: string
}

/** Looks a single order of the report up in the order panel. */
export function CheckOneButton({
  from,
  to,
  workspaceId,
  messageId,
}: CheckOneButtonProps) {
  const t = useTranslations("agentReports.orders.panel")
  const router = useRouter()

  const check = useAction(checkOnePanelOrderAction, {
    onSuccess: ({ data }: { data?: CheckOnePanelOrderResult }) => {
      if (data?.error) {
        toast.error(
          t(data.error === "notConfigured" ? "notConfigured" : "failed"),
        )
        return
      }
      toast.success(t("checkedOne"))
      router.refresh()
    },
    onError: () => toast.error(t("failed")),
  })

  return (
    <Button
      className="h-7 px-2 text-xs"
      disabled={check.isPending}
      onClick={() => check.execute({ from, to, workspaceId, messageId })}
      size="sm"
      type="button"
      variant="ghost"
    >
      {check.isPending ? (
        <Loader2Icon aria-hidden="true" className="size-3 animate-spin" />
      ) : (
        <SearchCheckIcon aria-hidden="true" className="size-3" />
      )}
      {check.isPending ? t("checking") : t("checkOne")}
    </Button>
  )
}
