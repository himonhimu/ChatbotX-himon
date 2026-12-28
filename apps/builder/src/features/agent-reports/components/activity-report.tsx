import type { AgentActivityReport } from "@chatbotx.io/business"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@chatbotx.io/ui/components/ui/table"
import { cn } from "@chatbotx.io/ui/lib/utils"
import {
  ClockIcon,
  CoffeeIcon,
  MessageSquareIcon,
  TriangleAlertIcon,
  UserCheckIcon,
} from "lucide-react"
import { getFormatter, getTranslations } from "next-intl/server"
import { LiveDot } from "@/components/live-dot"
import { splitDuration } from "../lib/params"
import { ACTIVITY_SEGMENT_CLASS, ActivityTimeline } from "./activity-timeline"
import { ReportEmpty, ReportSection, StatTile } from "./report-parts"

const HOUR_MS = 3_600_000

export async function ActivityReport({
  report,
  timezone,
}: {
  report: AgentActivityReport
  timezone: string
}) {
  const [t, format] = await Promise.all([
    getTranslations("agentReports"),
    getFormatter(),
  ])
  const { summary, rows } = report

  const duration = (ms: number): string => {
    const { hours, minutes } = splitDuration(ms)
    return hours > 0
      ? t("duration.hoursMinutes", { hours, minutes })
      : t("duration.minutes", { minutes })
  }
  const clock = (at: number): string =>
    format.dateTime(new Date(at), {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: timezone,
    })
  const day = (date: string): string =>
    format.dateTime(new Date(`${date}T12:00:00Z`), {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    })

  const perHour =
    summary.workedMs > 0
      ? format.number(summary.sent / (summary.workedMs / HOUR_MS), {
          maximumFractionDigits: 1,
        })
      : "0"
  const legend = (["working", "waiting", "break"] as const).map((kind) => (
    <span className="flex items-center gap-1.5" key={kind}>
      <span
        className={cn("size-2 rounded-full", ACTIVITY_SEGMENT_CLASS[kind])}
      />
      {t(`activity.legend.${kind}`)}
    </span>
  ))

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatTile
          hint={t("activity.usersActive", { count: summary.activeUsers })}
          icon={ClockIcon}
          label={t("activity.workTime")}
          value={duration(summary.workedMs)}
        />
        <StatTile
          hint={t("activity.perHour", { value: perHour })}
          icon={MessageSquareIcon}
          label={t("activity.messagesSent")}
          value={format.number(summary.sent)}
        />
        <StatTile
          hint={t("activity.noReplyHint", { count: summary.noReplyCount })}
          icon={TriangleAlertIcon}
          label={t("activity.noReply", { minutes: report.alertMinutes })}
          value={duration(summary.noReplyMs)}
        />
        <StatTile
          hint={t("activity.breakHint", {
            count: summary.breaks,
            average: duration(
              summary.breaks > 0 ? summary.breakMs / summary.breaks : 0,
            ),
          })}
          icon={CoffeeIcon}
          label={t("activity.breakTime")}
          value={duration(summary.breakMs)}
        />
        <StatTile
          hint={t("activity.workingNowHint")}
          icon={UserCheckIcon}
          label={t("activity.workingNow")}
          value={format.number(summary.workingNow)}
        />
      </div>

      <ReportSection
        aside={
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-muted-foreground text-xs">
            {legend}
          </div>
        }
        description={t("activity.idleHint", { minutes: report.breakMinutes })}
        title={t("activity.daily")}
      >
        {rows.length === 0 ? (
          <ReportEmpty>{t("activity.empty")}</ReportEmpty>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-5">
                  {t("activity.columns.user")}
                </TableHead>
                <TableHead>{t("activity.columns.date")}</TableHead>
                <TableHead>{t("activity.columns.firstIn")}</TableHead>
                <TableHead>{t("activity.columns.lastOut")}</TableHead>
                <TableHead className="text-end">
                  {t("activity.columns.worked")}
                </TableHead>
                <TableHead className="text-end">
                  {t("activity.columns.sent")}
                </TableHead>
                <TableHead className="text-end">
                  {t("activity.columns.noReply")}
                </TableHead>
                <TableHead className="text-end">
                  {t("activity.columns.breakTime")}
                </TableHead>
                <TableHead className="text-end">
                  {t("activity.columns.breaks")}
                </TableHead>
                <TableHead className="pe-5">
                  {t("activity.columns.timeline")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => {
                const name = row.user.name ?? t("externalUser")
                return (
                  <TableRow key={`${row.userKey}-${row.date}`}>
                    <TableCell className="ps-5 font-medium">
                      <span className="flex items-center gap-2">
                        {row.isLive && <LiveDot label={t("activity.live")} />}
                        {name}
                        {row.isLive && (
                          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-semibold text-[10px] text-emerald-600 dark:text-emerald-400">
                            {t("activity.live")}
                          </span>
                        )}
                      </span>
                    </TableCell>
                    <TableCell className="text-muted-foreground">
                      {day(row.date)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {clock(row.firstAt)}
                    </TableCell>
                    <TableCell className="tabular-nums">
                      {row.isLive ? t("activity.now") : clock(row.lastAt)}
                    </TableCell>
                    <TableCell className="text-end font-medium text-emerald-600 tabular-nums dark:text-emerald-400">
                      {duration(row.workedMs)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {format.number(row.sent)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {row.noReplyCount > 0 ? (
                        <span className="rounded bg-red-500/10 px-1.5 py-0.5 text-red-600 dark:text-red-400">
                          {duration(row.noReplyMs)} · {row.noReplyCount}×
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell className="text-end text-amber-600 tabular-nums dark:text-amber-400">
                      {duration(row.breakMs)}
                    </TableCell>
                    <TableCell className="text-end tabular-nums">
                      {format.number(row.breaks)}
                    </TableCell>
                    <TableCell className="pe-5">
                      <ActivityTimeline
                        label={`${name}, ${day(row.date)}`}
                        segments={row.segments}
                      />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        )}
      </ReportSection>
    </div>
  )
}
