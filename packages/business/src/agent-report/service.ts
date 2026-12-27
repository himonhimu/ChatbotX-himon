import { agentReportRepository } from "@chatbotx.io/database/repositories"
import { isRealCalendarDate } from "@chatbotx.io/utils/datetime"
import { addDays, differenceInCalendarDays, format, parseISO } from "date-fns"
import { fromZonedTime } from "date-fns-tz"
import { BaseService } from "../base.service"
import { ChatbotXException } from "../errors"
import {
  type ActivityDay,
  type ActivitySummary,
  computeActivity,
  createDayResolver,
  EXTERNAL_AGENT_KEY,
} from "./activity"
import {
  AGENT_REPORT_BREAK_MINUTES,
  AGENT_REPORT_DEFAULT_ALERT_MINUTES,
  AGENT_REPORT_MAX_DAYS,
} from "./limits"
import { looksLikeOrderSlip, parseOrderTotalFromText } from "./order-amount"

const MAX_ALERT_MINUTES = 240
const ROW_LIMIT = 300_000
const RECENT_ORDERS = 100
const SLIP_PREVIEW_LENGTH = 400

export type AgentReportUser = {
  key: string
  // Null for replies sent outside ChatbotX (no ChatbotX user is recorded).
  name: string | null
  isExternal: boolean
}

export type AgentReportRange = {
  // Local calendar days ("YYYY-MM-DD"), both inclusive.
  from: string
  to: string
  timezone: string
  workspaceId?: string
}

export type AgentActivityReport = {
  rows: (ActivityDay & { user: AgentReportUser })[]
  summary: ActivitySummary
  users: AgentReportUser[]
  alertMinutes: number
  breakMinutes: number
  truncated: boolean
}

export type AgentOrder = {
  messageId: string
  workspaceId: string
  conversationId: string
  at: number
  date: string
  amount: number
  user: AgentReportUser
  preview: string
}

export type AgentOrderTotals = { orders: number; amount: number }

export type AgentOrderReport = {
  totals: AgentOrderTotals
  byUser: (AgentOrderTotals & { user: AgentReportUser })[]
  byDay: (AgentOrderTotals & { date: string })[]
  recent: AgentOrder[]
  truncated: boolean
}

const userKeyOf = (senderId: string | null): string =>
  senderId ?? EXTERNAL_AGENT_KEY

class AgentReportService extends BaseService {
  /** Work time, breaks, messages sent and slow replies per user per day. */
  async getActivity(
    input: AgentReportRange & { userKey?: string; alertMinutes?: number },
  ): Promise<AgentActivityReport> {
    const window = this.resolveWindow(input)
    const alertMinutes = Math.min(
      MAX_ALERT_MINUTES,
      Math.max(
        1,
        Math.round(input.alertMinutes ?? AGENT_REPORT_DEFAULT_ALERT_MINUTES),
      ),
    )

    const [messages, incoming] = await Promise.all([
      agentReportRepository.listAgentMessages(window),
      agentReportRepository.listIncomingMessages(window),
    ])

    const report = computeActivity({
      messages: messages.map((row) => ({
        at: row.createdAt.getTime(),
        userKey: userKeyOf(row.senderId),
        conversationId: row.conversationId,
      })),
      incoming: incoming.map((row) => ({
        at: row.createdAt.getTime(),
        conversationId: row.conversationId,
      })),
      timezone: input.timezone,
      breakMinutes: AGENT_REPORT_BREAK_MINUTES,
      alertMinutes,
      now: Date.now(),
    })

    const users = await this.resolveUsers(report.days.map((day) => day.userKey))
    const allRows = report.days.map((day) => ({
      ...day,
      user: users.get(day.userKey) ?? externalUser(),
    }))

    // The user filter only narrows what is shown; the summary cards follow it.
    const rows = input.userKey
      ? allRows.filter((row) => row.userKey === input.userKey)
      : allRows
    const summary = input.userKey ? computeSummaryFor(rows) : report.summary

    return {
      rows,
      summary,
      users: [...users.values()],
      alertMinutes,
      breakMinutes: AGENT_REPORT_BREAK_MINUTES,
      truncated: messages.length >= ROW_LIMIT || incoming.length >= ROW_LIMIT,
    }
  }

  /** Orders (confirmation slips sent in chat) per user and per day. */
  async getOrders(input: AgentReportRange): Promise<AgentOrderReport> {
    const window = this.resolveWindow(input)
    const candidates =
      await agentReportRepository.listOrderSlipCandidates(window)
    const resolver = createDayResolver(input.timezone)

    // A slip is often re-sent after a correction: the same total in the same
    // conversation on the same day is one order, and the latest copy wins.
    const unique = new Map<
      string,
      Omit<AgentOrder, "user"> & { userKey: string }
    >()
    for (const row of candidates) {
      if (!looksLikeOrderSlip(row.text)) {
        continue
      }
      const amount = parseOrderTotalFromText(row.text)
      if (amount === null) {
        continue
      }
      const at = row.createdAt.getTime()
      const date = resolver.dateOf(at)
      unique.set(`${row.conversationId}|${date}|${amount}`, {
        messageId: row.id,
        workspaceId: row.workspaceId,
        conversationId: row.conversationId,
        at,
        date,
        amount,
        userKey: userKeyOf(row.senderId),
        preview: row.text.slice(0, SLIP_PREVIEW_LENGTH),
      })
    }

    const found = [...unique.values()]
    const users = await this.resolveUsers(found.map((order) => order.userKey))
    const orders: AgentOrder[] = found
      .map(({ userKey, ...order }) => ({
        ...order,
        user: users.get(userKey) ?? externalUser(),
      }))
      .sort((a, b) => b.at - a.at)

    const totals: AgentOrderTotals = { orders: 0, amount: 0 }
    const byUser = new Map<string, AgentOrderReport["byUser"][number]>()
    const byDay = new Map<string, AgentOrderReport["byDay"][number]>()
    for (const order of orders) {
      totals.orders += 1
      totals.amount += order.amount

      const userRow = byUser.get(order.user.key) ?? {
        user: order.user,
        orders: 0,
        amount: 0,
      }
      userRow.orders += 1
      userRow.amount += order.amount
      byUser.set(order.user.key, userRow)

      const dayRow = byDay.get(order.date) ?? {
        date: order.date,
        orders: 0,
        amount: 0,
      }
      dayRow.orders += 1
      dayRow.amount += order.amount
      byDay.set(order.date, dayRow)
    }

    return {
      totals,
      byUser: [...byUser.values()].sort((a, b) => b.orders - a.orders),
      byDay: [...byDay.values()].sort((a, b) => b.date.localeCompare(a.date)),
      recent: orders.slice(0, RECENT_ORDERS),
      truncated: candidates.length >= ROW_LIMIT,
    }
  }

  private resolveWindow(input: AgentReportRange) {
    if (!(isRealCalendarDate(input.from) && isRealCalendarDate(input.to))) {
      throw new ChatbotXException("Invalid report date", "invalidRange", 400)
    }
    const span = differenceInCalendarDays(
      parseISO(input.to),
      parseISO(input.from),
    )
    if (span < 0 || span >= AGENT_REPORT_MAX_DAYS) {
      throw new ChatbotXException("Invalid report range", "invalidRange", 400)
    }

    const dayAfter = format(addDays(parseISO(input.to), 1), "yyyy-MM-dd")
    return {
      from: fromZonedTime(`${input.from}T00:00:00`, input.timezone),
      to: fromZonedTime(`${dayAfter}T00:00:00`, input.timezone),
      workspaceId: input.workspaceId,
      limit: ROW_LIMIT,
    }
  }

  private async resolveUsers(
    keys: string[],
  ): Promise<Map<string, AgentReportUser>> {
    const distinct = [...new Set(keys)]
    const ids = distinct.filter((key) => key !== EXTERNAL_AGENT_KEY)
    const found = await agentReportRepository.listUserNames(ids)
    const names = new Map(
      found.map((user) => [user.id, user.name?.trim() || user.email]),
    )

    const users = new Map<string, AgentReportUser>()
    for (const key of distinct) {
      users.set(
        key,
        key === EXTERNAL_AGENT_KEY
          ? externalUser()
          : { key, name: names.get(key) ?? key, isExternal: false },
      )
    }
    return users
  }
}

function externalUser(): AgentReportUser {
  return { key: EXTERNAL_AGENT_KEY, name: null, isExternal: true }
}

function computeSummaryFor(rows: ActivityDay[]): ActivitySummary {
  return {
    workedMs: rows.reduce((sum, row) => sum + row.workedMs, 0),
    activeUsers: new Set(rows.map((row) => row.userKey)).size,
    sent: rows.reduce((sum, row) => sum + row.sent, 0),
    noReplyMs: rows.reduce((sum, row) => sum + row.noReplyMs, 0),
    noReplyCount: rows.reduce((sum, row) => sum + row.noReplyCount, 0),
    breakMs: rows.reduce((sum, row) => sum + row.breakMs, 0),
    breaks: rows.reduce((sum, row) => sum + row.breaks, 0),
    workingNow: new Set(
      rows.filter((row) => row.isLive).map((row) => row.userKey),
    ).size,
  }
}

export const agentReportService = new AgentReportService()
