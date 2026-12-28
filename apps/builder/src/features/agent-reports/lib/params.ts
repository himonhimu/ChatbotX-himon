import {
  AGENT_REPORT_DEFAULT_ALERT_MINUTES,
  AGENT_REPORT_MAX_DAYS,
} from "@chatbotx.io/business/agent-report-limits"
import { isRealCalendarDate } from "@chatbotx.io/utils/datetime"
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns"
import { formatInTimeZone } from "date-fns-tz"
import { PANEL_FILTERS, type PanelFilter } from "./panel-filter"

export const REPORT_TABS = ["orders", "activity"] as const
export type ReportTab = (typeof REPORT_TABS)[number]

export type ReportParams = {
  tab: ReportTab
  from: string
  to: string
  today: string
  userKey?: string
  alertMinutes: number
  // Orders only: narrows "Latest orders" to one order-panel group.
  panelFilter?: PanelFilter
  // True when the requested range was unusable and had to be corrected.
  adjusted: boolean
}

type RawParams = Record<string, string | string[] | undefined>

const first = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value

const USER_KEY = /^(?:external|\d{1,20})$/
const DAY = "yyyy-MM-dd"

/**
 * Reads the report filters from the URL. Anything missing or unusable falls
 * back to a safe value (today, all users) instead of failing the page.
 */
export function parseReportParams(
  raw: RawParams,
  timezone: string,
  now: Date = new Date(),
): ReportParams {
  const today = formatInTimeZone(now, timezone, DAY)
  const tabParam = first(raw.tab)
  const tab = REPORT_TABS.find((value) => value === tabParam) ?? "orders"

  const fromParam = first(raw.from)
  const toParam = first(raw.to)
  let from = fromParam && isRealCalendarDate(fromParam) ? fromParam : today
  let to = toParam && isRealCalendarDate(toParam) ? toParam : from
  let adjusted =
    (fromParam !== undefined && fromParam !== from) ||
    (toParam !== undefined && toParam !== to)

  if (from > to) {
    ;[from, to] = [to, from]
  }
  if (
    differenceInCalendarDays(parseISO(to), parseISO(from)) >=
    AGENT_REPORT_MAX_DAYS
  ) {
    from = format(addDays(parseISO(to), -(AGENT_REPORT_MAX_DAYS - 1)), DAY)
    adjusted = true
  }

  const userParam = first(raw.user)
  const alertParam = Number(first(raw.alert))
  const panelParam = first(raw.panel)

  return {
    tab,
    from,
    to,
    today,
    userKey: userParam && USER_KEY.test(userParam) ? userParam : undefined,
    alertMinutes:
      Number.isInteger(alertParam) && alertParam >= 1 && alertParam <= 240
        ? alertParam
        : AGENT_REPORT_DEFAULT_ALERT_MINUTES,
    panelFilter: PANEL_FILTERS.find((value) => value === panelParam),
    adjusted,
  }
}

/** Query string for a report link; defaults are left out to keep URLs short. */
export function buildReportQuery(
  params: Pick<
    ReportParams,
    "tab" | "from" | "to" | "userKey" | "alertMinutes" | "panelFilter"
  >,
): string {
  const query = new URLSearchParams({
    tab: params.tab,
    from: params.from,
    to: params.to,
  })
  if (params.userKey) {
    query.set("user", params.userKey)
  }
  if (params.alertMinutes !== AGENT_REPORT_DEFAULT_ALERT_MINUTES) {
    query.set("alert", String(params.alertMinutes))
  }
  if (params.panelFilter && params.tab === "orders") {
    query.set("panel", params.panelFilter)
  }
  return query.toString()
}

/** The same-length range immediately before or after the current one. */
export function shiftRange(
  range: { from: string; to: string },
  direction: -1 | 1,
): { from: string; to: string } {
  const days =
    differenceInCalendarDays(parseISO(range.to), parseISO(range.from)) + 1
  return {
    from: format(addDays(parseISO(range.from), direction * days), DAY),
    to: format(addDays(parseISO(range.to), direction * days), DAY),
  }
}

export function countRangeDays(range: { from: string; to: string }): number {
  return differenceInCalendarDays(parseISO(range.to), parseISO(range.from)) + 1
}

/** Whole hours and minutes of a duration, for "8h 08m" style labels. */
export function splitDuration(ms: number): { hours: number; minutes: string } {
  const totalMinutes = Math.round(ms / 60_000)
  const hours = Math.floor(totalMinutes / 60)
  const minutes = totalMinutes % 60
  return {
    hours,
    minutes: hours > 0 ? String(minutes).padStart(2, "0") : String(minutes),
  }
}
