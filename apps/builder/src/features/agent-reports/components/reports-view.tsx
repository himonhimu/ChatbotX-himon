import {
  AGENT_REPORT_MAX_DAYS,
  agentReportService,
  linkPlacedOrders,
  orderPanelService,
  placedOrderService,
} from "@chatbotx.io/business"
import { cn } from "@chatbotx.io/ui/lib/utils"
import Link from "next/link"
import { getTranslations } from "next-intl/server"
import { getUserTimezone } from "@/lib/timezone"
import {
  buildReportQuery,
  countRangeDays,
  parseReportParams,
  REPORT_TABS,
} from "../lib/params"
import { ActivityReport } from "./activity-report"
import { OrdersReport } from "./orders-report"
import { ReportFilters } from "./report-filters"
import { ReportNote } from "./report-parts"

type ReportsViewProps = {
  rawParams: Record<string, string | string[] | undefined>
  // Where the tabs and filters link back to, e.g. `/admin/reports`.
  basePath: string
  // Limits the report to one workspace. Omitted only on the platform admin
  // page, which reads every workspace. The caller is responsible for checking
  // that the viewer may see this scope.
  workspaceId?: string
}

/** Orders and activity per user. Shared by the admin and workspace pages. */
export async function ReportsView({
  rawParams,
  basePath,
  workspaceId,
}: ReportsViewProps) {
  const [t, timezone] = await Promise.all([
    getTranslations("agentReports"),
    getUserTimezone(),
  ])
  const params = parseReportParams(rawParams, timezone)
  const range = { from: params.from, to: params.to, timezone, workspaceId }

  const activity =
    params.tab === "activity"
      ? await agentReportService.getActivity({
          ...range,
          userKey: params.userKey,
          alertMinutes: params.alertMinutes,
        })
      : null
  const orders =
    params.tab === "orders" ? await agentReportService.getOrders(range) : null

  // What the last "Check in order panel" run found, and whether any of the
  // workspaces on screen has a panel to check against.
  const [storedChecks, panelSettings, placedOrders] = orders
    ? await Promise.all([
        orderPanelService.getChecks(
          orders.recent.map((order) => order.messageId),
        ),
        Promise.all(
          [
            ...new Set(
              workspaceId
                ? [workspaceId]
                : orders.recent.map((order) => order.workspaceId),
            ),
          ].map((id) => orderPanelService.getSettings(id)),
        ),
        placedOrderService.listForConversations(
          orders.recent.map((order) => order.conversationId),
        ),
      ])
    : [{}, [], {}]
  // An order placed from a chat with "Place order" counts as placed for that
  // chat's confirmation, without anyone running a check.
  const panelChecks = orders
    ? linkPlacedOrders(orders.recent, placedOrders, storedChecks)
    : storedChecks
  const panelConfigured = panelSettings.some(Boolean)

  const truncated = activity?.truncated || orders?.truncated
  const hasExternal =
    activity?.users.some((entry) => entry.isExternal) ||
    orders?.byUser.some((row) => row.user.isExternal)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="font-bold text-lg sm:text-xl">{t("title")}</h3>
          <p className="text-muted-foreground text-sm">{t("description")}</p>
        </div>

        <nav className="flex gap-1 rounded-lg border bg-card p-1">
          {REPORT_TABS.map((tab) => (
            <Link
              aria-current={tab === params.tab ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 font-medium text-sm transition-colors",
                tab === params.tab
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
              href={`${basePath}?${buildReportQuery({ ...params, tab })}`}
              key={tab}
            >
              {t(`tabs.${tab}`)}
            </Link>
          ))}
        </nav>
      </div>

      <ReportFilters
        basePath={basePath}
        key={`${params.tab}-${params.alertMinutes}`}
        params={params}
        users={activity?.users}
      />

      {params.adjusted && (
        <ReportNote>
          {t("invalidRange", { days: AGENT_REPORT_MAX_DAYS })}
        </ReportNote>
      )}
      {truncated && <ReportNote>{t("truncated")}</ReportNote>}

      {activity && <ActivityReport report={activity} timezone={timezone} />}
      {orders && (
        <OrdersReport
          panel={{
            checks: panelChecks,
            configured: panelConfigured,
            filter: params.panelFilter,
            filterHref: (panelFilter) =>
              `${basePath}?${buildReportQuery({ ...params, panelFilter })}`,
            from: params.from,
            to: params.to,
            workspaceId,
          }}
          rangeDays={countRangeDays(params)}
          report={orders}
          timezone={timezone}
        />
      )}

      {hasExternal && <ReportNote>{t("externalHint")}</ReportNote>}
    </div>
  )
}
