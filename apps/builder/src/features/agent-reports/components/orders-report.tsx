import type { AgentOrderReport } from "@chatbotx.io/business"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@chatbotx.io/ui/components/ui/table"
import {
  BanknoteIcon,
  ExternalLinkIcon,
  ReceiptIcon,
  ShoppingBagIcon,
} from "lucide-react"
import Link from "next/link"
import { getFormatter, getTranslations } from "next-intl/server"
import { ReportEmpty, ReportSection, StatTile } from "./report-parts"

export async function OrdersReport({
  report,
  timezone,
  rangeDays,
}: {
  report: AgentOrderReport
  timezone: string
  rangeDays: number
}) {
  const [t, format] = await Promise.all([
    getTranslations("agentReports"),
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
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="ps-5">
                    {t("orders.columns.date")}
                  </TableHead>
                  <TableHead>{t("orders.columns.time")}</TableHead>
                  <TableHead>{t("orders.columns.user")}</TableHead>
                  <TableHead className="text-end">
                    {t("orders.columns.amount")}
                  </TableHead>
                  <TableHead>{t("orders.columns.message")}</TableHead>
                  <TableHead className="pe-5" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.recent.map((order) => (
                  <TableRow key={order.messageId}>
                    <TableCell className="whitespace-nowrap ps-5 text-muted-foreground">
                      {day(order.date)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap tabular-nums">
                      {format.dateTime(new Date(order.at), {
                        hour: "2-digit",
                        minute: "2-digit",
                        timeZone: timezone,
                      })}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {order.user.name ?? t("externalUser")}
                    </TableCell>
                    <TableCell className="text-end font-semibold tabular-nums">
                      {money(order.amount)}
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
                      <Link
                        aria-label={t("orders.openChat")}
                        className="inline-flex items-center gap-1 whitespace-nowrap text-primary text-xs hover:underline"
                        href={`/space/${order.workspaceId}/inbox?conversationId=${order.conversationId}`}
                        target="_blank"
                      >
                        {t("orders.openChat")}
                        <ExternalLinkIcon
                          aria-hidden="true"
                          className="size-3"
                        />
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ReportSection>
        </>
      )}
    </div>
  )
}
