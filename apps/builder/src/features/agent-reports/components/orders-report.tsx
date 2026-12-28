import type {
  AgentOrderReport,
  OrderPanelCheck,
  PanelState,
} from "@chatbotx.io/business"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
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
  BanknoteIcon,
  ExternalLinkIcon,
  ReceiptIcon,
  ShoppingBagIcon,
} from "lucide-react"
import Link from "next/link"
import { getFormatter, getTranslations } from "next-intl/server"
import { CheckOneButton } from "@/features/order-panel/components/check-one-button"
import { CheckPanelButton } from "@/features/order-panel/components/check-panel-button"
import { OrderNumberButton } from "@/features/order-panel/components/order-number-button"
import {
  countPanelFilters,
  matchesPanelFilter,
  PANEL_FILTERS,
  type PanelFilter,
} from "../lib/panel-filter"
import {
  ExcludeOrderButton,
  RestoreOrderButton,
} from "./order-exclusion-buttons"
import { ReportEmpty, ReportSection, StatTile } from "./report-parts"

type PanelProps = {
  checks: Record<string, OrderPanelCheck>
  // False when no workspace on screen has an order panel set up.
  configured: boolean
  // The group the table is narrowed to, and the link for each group.
  filter?: PanelFilter
  filterHref: (filter: PanelFilter | undefined) => string
  from: string
  to: string
  workspaceId?: string
}

// The local calendar day ("YYYY-MM-DD") of a moment, for `day()` below.
const dateInZone = (at: number, timeZone: string): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(at))

const PANEL_BADGE_CLASS: Record<PanelState | "unchecked", string> = {
  matched:
    "border-transparent bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  partial:
    "border-transparent bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  no_match:
    "border-transparent bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  no_order:
    "border-transparent bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  no_number: "border-transparent bg-muted text-muted-foreground",
  error: "border-transparent bg-muted text-muted-foreground",
  unchecked: "border-dashed bg-transparent text-muted-foreground",
}

export async function OrdersReport({
  report,
  timezone,
  rangeDays,
  panel,
}: {
  report: AgentOrderReport
  timezone: string
  rangeDays: number
  panel: PanelProps
}) {
  const [t, tSettings, format] = await Promise.all([
    getTranslations("agentReports"),
    getTranslations("settings"),
    getFormatter(),
  ])
  const { totals } = report

  const money = (amount: number): string =>
    format.number(amount, { maximumFractionDigits: 0 })
  const average = (row: { orders: number; amount: number }): string =>
    row.orders > 0 ? money(row.amount / row.orders) : "—"
  const day = (date: string): string =>
    format.dateTime(new Date(`${date}T12:00:00Z`), {
      weekday: "short",
      month: "short",
      day: "numeric",
      timeZone: "UTC",
    })
  const perDay = format.number(totals.orders / rangeDays, {
    maximumFractionDigits: 1,
  })
  const time = (at: number): string =>
    format.dateTime(new Date(at), {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: timezone,
    })
  const phoneList = (phones: string[]) =>
    phones.length === 0 ? (
      <span className="text-muted-foreground">—</span>
    ) : (
      <div className="flex flex-col" dir="ltr">
        {phones.map((phone) => (
          <span key={phone}>{phone}</span>
        ))}
      </div>
    )
  const chatLink = (order: { workspaceId: string; conversationId: string }) => (
    <Link
      aria-label={t("orders.openChat")}
      className="inline-flex items-center gap-1 whitespace-nowrap text-primary text-xs hover:underline"
      href={`/space/${order.workspaceId}/inbox?conversationId=${order.conversationId}`}
      target="_blank"
    >
      {t("orders.openChat")}
      <ExternalLinkIcon aria-hidden="true" className="size-3" />
    </Link>
  )
  const panelCounts = countPanelFilters(
    report.recent.map((order) => panel.checks[order.messageId]),
  )
  const { filter: panelFilter } = panel
  const shownOrders = panelFilter
    ? report.recent.filter((order) =>
        matchesPanelFilter(panel.checks[order.messageId], panelFilter),
      )
    : report.recent
  const filterChip = (
    filter: PanelFilter | undefined,
    label: string,
    count: number,
  ) => (
    <Link
      aria-current={filter === panelFilter ? "true" : undefined}
      className={cn(
        "inline-flex items-center gap-2 rounded-md border px-2.5 py-1 text-xs transition-colors",
        filter === panelFilter
          ? "border-primary bg-primary text-primary-foreground"
          : "bg-card text-muted-foreground hover:bg-accent hover:text-foreground",
      )}
      href={panel.filterHref(filter)}
      key={filter ?? "all"}
      scroll={false}
    >
      {label}
      <span className="font-semibold tabular-nums">{format.number(count)}</span>
    </Link>
  )
  const renderPanel = (
    order: { messageId: string },
    check: OrderPanelCheck | undefined,
  ) => {
    const state = check?.state ?? "unchecked"
    return (
      <div className="flex flex-col items-start gap-1">
        <Badge className={PANEL_BADGE_CLASS[state]} variant="outline">
          {t(`orders.panel.state.${state}`)}
        </Badge>
        {check?.orderId != null && (
          <span className="text-muted-foreground text-xs">
            {t("orders.panel.order", {
              id: String(check.orderId),
              total: money(check.orderTotal ?? 0),
              status: check.orderStatus ?? "",
            })}
          </span>
        )}
        {check?.placed && (
          <span className="text-muted-foreground text-xs italic">
            {t("orders.panel.placedHere")}
          </span>
        )}
        {check?.manual && (
          <span className="text-muted-foreground text-xs italic">
            {t("orders.panel.manual.badge")}
          </span>
        )}
        {panel.configured && (
          <CheckOneButton
            from={panel.from}
            messageId={order.messageId}
            to={panel.to}
            workspaceId={panel.workspaceId}
          />
        )}
        {panel.configured && (
          <OrderNumberButton
            current={check?.manual ? check.orderId : null}
            from={panel.from}
            messageId={order.messageId}
            to={panel.to}
            workspaceId={panel.workspaceId}
          />
        )}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile
          hint={t("orders.perDay", { value: perDay })}
          icon={ShoppingBagIcon}
          label={t("orders.total")}
          value={format.number(totals.orders)}
        />
        <StatTile
          icon={BanknoteIcon}
          label={t("orders.amount")}
          value={money(totals.amount)}
        />
        <StatTile
          icon={ReceiptIcon}
          label={t("orders.average")}
          value={average(totals)}
        />
      </div>

      {totals.orders === 0 ? (
        <ReportSection
          description={t("orders.howDetected")}
          title={t("orders.byUser")}
        >
          <ReportEmpty>{t("orders.empty")}</ReportEmpty>
        </ReportSection>
      ) : (
        <>
          <div className="grid items-start gap-4 xl:grid-cols-2">
            <ReportSection
              description={t("orders.howDetected")}
              title={t("orders.byUser")}
            >
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="ps-5">
                      {t("orders.columns.user")}
                    </TableHead>
                    <TableHead className="text-end">
                      {t("orders.columns.orders")}
                    </TableHead>
                    <TableHead className="text-end">
                      {t("orders.columns.amount")}
                    </TableHead>
                    <TableHead className="text-end">
                      {t("orders.columns.average")}
                    </TableHead>
                    <TableHead className="pe-5 text-end">
                      {t("orders.columns.share")}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.byUser.map((row) => (
                    <TableRow key={row.user.key}>
                      <TableCell className="ps-5 font-medium">
                        {row.user.name ?? t("externalUser")}
                      </TableCell>
                      <TableCell className="text-end font-semibold tabular-nums">
                        {format.number(row.orders)}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">
                        {money(row.amount)}
                      </TableCell>
                      <TableCell className="text-end tabular-nums">
                        {average(row)}
                      </TableCell>
                      <TableCell className="pe-5 text-end text-muted-foreground tabular-nums">
                        {format.number(row.orders / totals.orders, {
                          style: "percent",
                          maximumFractionDigits: 0,
                        })}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </ReportSection>

            <ReportSection title={t("orders.byDay")}>
              <div className="max-h-96 overflow-y-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="ps-5">
                        {t("orders.columns.date")}
                      </TableHead>
                      <TableHead className="text-end">
                        {t("orders.columns.orders")}
                      </TableHead>
                      <TableHead className="text-end">
                        {t("orders.columns.amount")}
                      </TableHead>
                      <TableHead className="pe-5 text-end">
                        {t("orders.columns.average")}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {report.byDay.map((row) => (
                      <TableRow key={row.date}>
                        <TableCell className="ps-5">{day(row.date)}</TableCell>
                        <TableCell className="text-end font-semibold tabular-nums">
                          {format.number(row.orders)}
                        </TableCell>
                        <TableCell className="text-end tabular-nums">
                          {money(row.amount)}
                        </TableCell>
                        <TableCell className="pe-5 text-end tabular-nums">
                          {average(row)}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            </ReportSection>
          </div>

          <ReportSection
            description={t("orders.recentHint")}
            title={t("orders.recent")}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-5 pb-3">
              <p className="text-muted-foreground text-xs">
                {panel.configured
                  ? t("orders.panel.hint")
                  : t("orders.panel.notConfigured")}
              </p>
              <div className="flex items-center gap-3">
                {!panel.configured && panel.workspaceId && (
                  <Link
                    className="text-primary text-xs hover:underline"
                    href={`/space/${panel.workspaceId}/settings/general`}
                  >
                    {tSettings("title")}
                  </Link>
                )}
                <CheckPanelButton
                  disabled={!panel.configured}
                  from={panel.from}
                  to={panel.to}
                  workspaceId={panel.workspaceId}
                />
              </div>
            </div>
            <div className="flex flex-wrap gap-2 px-5 pb-3">
              {filterChip(
                undefined,
                t("orders.panel.summary.all"),
                report.recent.length,
              )}
              {PANEL_FILTERS.map((filter) =>
                filterChip(
                  filter,
                  t(`orders.panel.summary.${filter}`),
                  panelCounts[filter],
                ),
              )}
            </div>
            {shownOrders.length === 0 && (
              <ReportEmpty>{t("orders.panel.summary.empty")}</ReportEmpty>
            )}
            <Table className={shownOrders.length === 0 ? "hidden" : undefined}>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-5">
                    {t("orders.columns.date")}
                  </TableHead>
                  <TableHead>{t("orders.columns.time")}</TableHead>
                  <TableHead>{t("orders.columns.user")}</TableHead>
                  <TableHead>{t("orders.columns.phone")}</TableHead>
                  <TableHead className="text-end">
                    {t("orders.columns.amount")}
                  </TableHead>
                  <TableHead>{t("orders.columns.panel")}</TableHead>
                  <TableHead>{t("orders.columns.message")}</TableHead>
                  <TableHead className="pe-5" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {shownOrders.map((order) => (
                  <TableRow key={order.messageId}>
                    <TableCell className="whitespace-nowrap ps-5 text-muted-foreground">
                      {day(order.date)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {time(order.at)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {order.user.name ?? t("externalUser")}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {phoneList(order.phones)}
                    </TableCell>
                    <TableCell className="text-end font-semibold tabular-nums">
                      {money(order.amount)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {renderPanel(order, panel.checks[order.messageId])}
                    </TableCell>
                    <TableCell className="max-w-md">
                      <p
                        className="line-clamp-2 whitespace-normal text-muted-foreground text-xs"
                        dir="auto"
                      >
                        {order.preview}
                      </p>
                    </TableCell>
                    <TableCell className="pe-5 text-end">
                      <div className="flex flex-col items-end gap-1">
                        {chatLink(order)}
                        <ExcludeOrderButton
                          messageId={order.messageId}
                          workspaceId={order.workspaceId}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ReportSection>
        </>
      )}

      {report.excluded.length > 0 && (
        <ReportSection
          description={t("orders.excluded.hint")}
          title={t("orders.excluded.title", {
            count: report.excluded.length,
          })}
        >
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="ps-5">
                  {t("orders.columns.date")}
                </TableHead>
                <TableHead>{t("orders.columns.time")}</TableHead>
                <TableHead>{t("orders.columns.user")}</TableHead>
                <TableHead>{t("orders.columns.phone")}</TableHead>
                <TableHead className="text-end">
                  {t("orders.columns.amount")}
                </TableHead>
                <TableHead>{t("orders.excluded.note")}</TableHead>
                <TableHead>{t("orders.columns.message")}</TableHead>
                <TableHead className="pe-5" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {report.excluded.map((order) => (
                <TableRow key={order.messageId}>
                  <TableCell className="whitespace-nowrap ps-5 text-muted-foreground">
                    {day(order.date)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {time(order.at)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    {order.user.name ?? t("externalUser")}
                  </TableCell>
                  <TableCell className="whitespace-nowrap tabular-nums">
                    {phoneList(order.phones)}
                  </TableCell>
                  <TableCell className="text-end font-semibold tabular-nums">
                    {money(order.amount)}
                  </TableCell>
                  <TableCell className="max-w-56">
                    <p className="whitespace-normal text-sm" dir="auto">
                      {order.exclusion.note}
                    </p>
                    <p className="whitespace-normal text-muted-foreground text-xs">
                      {order.exclusion.excludedBy
                        ? t("orders.excluded.by", {
                            name: order.exclusion.excludedBy,
                            date: day(
                              dateInZone(order.exclusion.excludedAt, timezone),
                            ),
                          })
                        : day(dateInZone(order.exclusion.excludedAt, timezone))}
                    </p>
                  </TableCell>
                  <TableCell className="max-w-md">
                    <p
                      className="line-clamp-2 whitespace-normal text-muted-foreground text-xs"
                      dir="auto"
                    >
                      {order.preview}
                    </p>
                  </TableCell>
                  <TableCell className="pe-5 text-end">
                    <div className="flex flex-col items-end gap-1">
                      {chatLink(order)}
                      <RestoreOrderButton
                        messageId={order.messageId}
                        workspaceId={order.workspaceId}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </ReportSection>
      )}
    </div>
  )
}
