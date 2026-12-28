"use client"

import type { AgentReportUser } from "@chatbotx.io/business"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import { ChevronLeftIcon, ChevronRightIcon, RefreshCwIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useId, useState, useTransition } from "react"
import { buildReportQuery, type ReportParams, shiftRange } from "../lib/params"

type ReportFiltersProps = {
  // The page these filters belong to, e.g. `/admin/reports`.
  basePath: string
  params: ReportParams
  // Activity only: who can be picked, and the slow-reply limit.
  users?: AgentReportUser[]
}

const SELECT_CLASS =
  "h-9 w-full min-w-40 rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30"

export function ReportFilters({ basePath, params, users }: ReportFiltersProps) {
  const t = useTranslations("agentReports")
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [alertMinutes, setAlertMinutes] = useState(String(params.alertMinutes))
  const ids = { from: useId(), to: useId(), user: useId(), alert: useId() }

  const go = (next: Partial<ReportParams>) => {
    const query = buildReportQuery({ ...params, ...next })
    startTransition(() => router.push(`${basePath}?${query}`))
  }

  const applyAlert = () => {
    const minutes = Number(alertMinutes)
    if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 240) {
      go({ alertMinutes: minutes })
    }
  }

  return (
    <div
      aria-busy={isPending}
      className="flex flex-wrap items-end gap-x-6 gap-y-3 rounded-lg border bg-card p-4"
    >
      <div className="flex flex-wrap items-end gap-2">
        <Button
          aria-label={t("filters.previous")}
          onClick={() => go(shiftRange(params, -1))}
          size="icon"
          title={t("filters.previous")}
          type="button"
          variant="outline"
        >
          <ChevronLeftIcon className="size-4 rtl:rotate-180" />
        </Button>
        <Button
          aria-label={t("filters.next")}
          disabled={params.to >= params.today}
          onClick={() => go(shiftRange(params, 1))}
          size="icon"
          title={t("filters.next")}
          type="button"
          variant="outline"
        >
          <ChevronRightIcon className="size-4 rtl:rotate-180" />
        </Button>

        <div className="grid gap-1">
          <Label className="text-muted-foreground text-xs" htmlFor={ids.from}>
            {t("filters.from")}
          </Label>
          <Input
            id={ids.from}
            max={params.to}
            onChange={(e) => e.target.value && go({ from: e.target.value })}
            type="date"
            value={params.from}
          />
        </div>
        <div className="grid gap-1">
          <Label className="text-muted-foreground text-xs" htmlFor={ids.to}>
            {t("filters.to")}
          </Label>
          <Input
            id={ids.to}
            max={params.today}
            min={params.from}
            onChange={(e) => e.target.value && go({ to: e.target.value })}
            type="date"
            value={params.to}
          />
        </div>
        <Button
          onClick={() => go({ from: params.today, to: params.today })}
          type="button"
          variant="outline"
        >
          {t("filters.today")}
        </Button>
        <Button
          disabled={isPending}
          onClick={() => startTransition(() => router.refresh())}
          type="button"
          variant="outline"
        >
          <RefreshCwIcon
            aria-hidden="true"
            className={isPending ? "size-4 animate-spin" : "size-4"}
          />
          {t("filters.refresh")}
        </Button>
      </div>

      {users && (
        <div className="flex flex-wrap items-end gap-4 md:ms-auto">
          <div className="grid gap-1">
            <Label className="text-muted-foreground text-xs" htmlFor={ids.user}>
              {t("filters.user")}
            </Label>
            <select
              className={SELECT_CLASS}
              id={ids.user}
              onChange={(e) => go({ userKey: e.target.value || undefined })}
              value={params.userKey ?? ""}
            >
              <option value="">{t("filters.allUsers")}</option>
              {users.map((user) => (
                <option key={user.key} value={user.key}>
                  {user.name ?? t("externalUser")}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-1">
            <Label
              className="text-muted-foreground text-xs"
              htmlFor={ids.alert}
            >
              {t("filters.alert")}
            </Label>
            <div className="flex items-center gap-2">
              <Input
                className="w-20"
                id={ids.alert}
                inputMode="numeric"
                max={240}
                min={1}
                onChange={(e) => setAlertMinutes(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && applyAlert()}
                type="number"
                value={alertMinutes}
              />
              <span className="text-muted-foreground text-sm">
                {t("filters.minutes")}
              </span>
              <Button onClick={applyAlert} type="button">
                {t("filters.apply")}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
