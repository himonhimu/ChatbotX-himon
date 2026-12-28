"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import { Loader2Icon, SearchCheckIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { toast } from "sonner"
import {
  checkAllPanelOrdersAction,
  checkWorkspacePanelOrdersAction,
} from "../actions/order-panel.actions"

type CheckPanelButtonProps = {
  // True while no order panel is set up: the button shows but cannot run.
  disabled?: boolean
  from: string
  to: string
  // Omitted on the platform admin report, which covers every workspace.
  workspaceId?: string
}

type Progress = { done: number; total: number }

// A run can never need more calls than this; stops a loop if the server ever
// kept answering "more to do".
const MAX_BATCHES = 200

export function CheckPanelButton({
  disabled = false,
  from,
  to,
  workspaceId,
}: CheckPanelButtonProps) {
  const t = useTranslations("agentReports.orders.panel")
  const router = useRouter()
  const [progress, setProgress] = useState<Progress | null>(null)

  // The server looks up a few orders per call and says where the next call
  // starts, so the bar can move and finished rows fill in while it runs.
  const run = async () => {
    setProgress({ done: 0, total: 0 })
    let offset = 0
    let checked = 0
    try {
      for (let batch = 0; batch < MAX_BATCHES; batch += 1) {
        const input = { from, to, offset }
        const result = workspaceId
          ? await checkWorkspacePanelOrdersAction.bind(null, workspaceId)(input)
          : await checkAllPanelOrdersAction(input)
        const data = result?.data
        if (!data || data.error) {
          toast.error(t("failed"))
          return
        }
        checked += data.checked ?? 0
        const total = data.total ?? 0
        const next = data.nextOffset ?? null
        setProgress({ done: next ?? total, total })
        router.refresh()
        if (next === null) {
          break
        }
        offset = next
      }
      if (checked === 0) {
        toast.error(t("notConfigured"))
        return
      }
      toast.success(t("checked", { count: checked }))
    } catch {
      toast.error(t("failed"))
    } finally {
      setProgress(null)
      router.refresh()
    }
  }

  const isRunning = progress !== null
  const percent =
    progress && progress.total > 0
      ? Math.round((progress.done / progress.total) * 100)
      : 0

  return (
    <div className="flex items-center gap-3">
      {isRunning && (
        <div
          aria-label={t("check")}
          aria-valuemax={100}
          aria-valuemin={0}
          aria-valuenow={percent}
          className="h-1.5 w-28 overflow-hidden rounded-full bg-muted"
          role="progressbar"
        >
          <div
            className="h-full rounded-full bg-primary transition-[width] duration-300"
            style={{ width: `${percent}%` }}
          />
        </div>
      )}
      <Button
        disabled={disabled || isRunning}
        onClick={run}
        size="sm"
        type="button"
        variant="outline"
      >
        {isRunning ? (
          <Loader2Icon aria-hidden="true" className="size-4 animate-spin" />
        ) : (
          <SearchCheckIcon aria-hidden="true" className="size-4" />
        )}
        {isRunning && progress.total > 0
          ? t("progress", { done: progress.done, total: progress.total })
          : null}
        {isRunning && progress.total === 0 ? t("checking") : null}
        {isRunning ? null : t("check")}
      </Button>
    </div>
  )
}
