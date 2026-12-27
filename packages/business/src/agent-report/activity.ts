import { fromZonedTime } from "date-fns-tz"

const MINUTE_MS = 60_000
const DAY_MINUTES = 1440

/** Sender key for replies that were not sent from inside ChatbotX. */
export const EXTERNAL_AGENT_KEY = "external"

/** A user counts as "working now" this long after their last message. */
export const LIVE_WINDOW_MS = 2 * MINUTE_MS

export type ActivityMessage = {
  at: number
  userKey: string
  conversationId: string
}

export type ActivityIncoming = {
  at: number
  conversationId: string
}

export type ActivitySegmentKind = "working" | "break" | "waiting"

/** A stretch of the day, in minutes since local midnight. */
export type ActivitySegment = {
  kind: ActivitySegmentKind
  start: number
  end: number
}

export type ActivityDay = {
  userKey: string
  date: string
  firstAt: number
  lastAt: number
  isLive: boolean
  workedMs: number
  sent: number
  noReplyMs: number
  noReplyCount: number
  breakMs: number
  breaks: number
  segments: ActivitySegment[]
}

export type ActivitySummary = {
  workedMs: number
  activeUsers: number
  sent: number
  noReplyMs: number
  noReplyCount: number
  breakMs: number
  breaks: number
  workingNow: number
}

export type ActivityReport = {
  days: ActivityDay[]
  summary: ActivitySummary
}

type ComputeInput = {
  messages: ActivityMessage[]
  incoming: ActivityIncoming[]
  timezone: string
  // A gap this long between two of a user's messages is a break.
  breakMinutes: number
  // A customer waiting this long for a reply is counted as "no reply".
  alertMinutes: number
  now: number
}

/** Local calendar day ("YYYY-MM-DD") and its start instant, per timezone. */
export function createDayResolver(timezone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
  const starts = new Map<string, number>()

  const dateOf = (at: number): string => formatter.format(at)
  const startOf = (date: string): number => {
    let start = starts.get(date)
    if (start === undefined) {
      start = fromZonedTime(`${date}T00:00:00`, timezone).getTime()
      starts.set(date, start)
    }
    return start
  }
  const minuteOf = (at: number, date: string): number =>
    Math.min(DAY_MINUTES, Math.max(0, (at - startOf(date)) / MINUTE_MS))

  return { dateOf, startOf, minuteOf }
}

type Tracked = ActivityMessage & { stretchStart: number }

/**
 * Turns raw message timestamps into one activity row per user per local day.
 *
 * A user's day runs from their first to their last message. Consecutive
 * messages less than `breakMinutes` apart are one working stretch; a longer
 * gap is a break. A "no reply" is a customer message that waited at least
 * `alertMinutes` for the answer, counted against whoever answered and only
 * for the part of the wait that fell inside that user's working stretch — so
 * time on a break is never also counted as ignoring a customer.
 */
export function computeActivity(input: ComputeInput): ActivityReport {
  const breakMs = input.breakMinutes * MINUTE_MS
  const alertMs = input.alertMinutes * MINUTE_MS
  const resolver = createDayResolver(input.timezone)

  const groups = new Map<string, Tracked[]>()
  for (const message of input.messages) {
    const key = `${message.userKey}|${resolver.dateOf(message.at)}`
    const group = groups.get(key)
    const tracked = { ...message, stretchStart: message.at }
    if (group) {
      group.push(tracked)
    } else {
      groups.set(key, [tracked])
    }
  }

  const days = new Map<string, ActivityDay>()
  const tracked: Tracked[] = []

  for (const [key, group] of groups) {
    group.sort((a, b) => a.at - b.at)
    const first = group[0]
    const last = group.at(-1)
    if (!(first && last)) {
      continue
    }
    const date = resolver.dateOf(first.at)
    const day: ActivityDay = {
      userKey: first.userKey,
      date,
      firstAt: first.at,
      lastAt: last.at,
      isLive: input.now - last.at <= LIVE_WINDOW_MS && input.now >= last.at,
      workedMs: 0,
      sent: group.length,
      noReplyMs: 0,
      noReplyCount: 0,
      breakMs: 0,
      breaks: 0,
      segments: [],
    }

    let stretchStart = first.at
    let previous = first
    for (const message of group.slice(1)) {
      const gap = message.at - previous.at
      if (gap >= breakMs) {
        pushSegment(day, resolver, "working", stretchStart, previous.at)
        pushSegment(day, resolver, "break", previous.at, message.at)
        day.breakMs += gap
        day.breaks += 1
        stretchStart = message.at
      } else {
        day.workedMs += gap
      }
      message.stretchStart = stretchStart
      previous = message
    }
    pushSegment(day, resolver, "working", stretchStart, last.at)

    days.set(key, day)
    tracked.push(...group)
  }

  applyWaits({ tracked, incoming: input.incoming, alertMs, days, resolver })

  const rows = [...days.values()].sort(
    (a, b) => b.date.localeCompare(a.date) || b.workedMs - a.workedMs,
  )

  return { days: rows, summary: summarize(rows) }
}

function pushSegment(
  day: ActivityDay,
  resolver: ReturnType<typeof createDayResolver>,
  kind: ActivitySegmentKind,
  from: number,
  to: number,
) {
  const start = resolver.minuteOf(from, day.date)
  // A lone message still deserves a visible sliver on the timeline.
  const end = Math.max(resolver.minuteOf(to, day.date), start + 1)
  day.segments.push({ kind, start, end: Math.min(end, DAY_MINUTES) })
}

function applyWaits(props: {
  tracked: Tracked[]
  incoming: ActivityIncoming[]
  alertMs: number
  days: Map<string, ActivityDay>
  resolver: ReturnType<typeof createDayResolver>
}) {
  const { tracked, incoming, alertMs, days, resolver } = props

  type ConversationEvent = { at: number; reply?: Tracked }
  const byConversation = new Map<string, ConversationEvent[]>()
  const add = (conversationId: string, event: ConversationEvent) => {
    const events = byConversation.get(conversationId)
    if (events) {
      events.push(event)
    } else {
      byConversation.set(conversationId, [event])
    }
  }
  for (const message of incoming) {
    add(message.conversationId, { at: message.at })
  }
  for (const reply of tracked) {
    add(reply.conversationId, { at: reply.at, reply })
  }

  for (const events of byConversation.values()) {
    events.sort((a, b) => a.at - b.at)
    let waitingSince: number | null = null

    for (const event of events) {
      if (!event.reply) {
        waitingSince ??= event.at
        continue
      }
      if (waitingSince === null) {
        continue
      }

      const from = Math.max(waitingSince, event.reply.stretchStart)
      const waited = event.at - from
      waitingSince = null
      if (waited < alertMs) {
        continue
      }

      const date = resolver.dateOf(event.at)
      const day = days.get(`${event.reply.userKey}|${date}`)
      if (!day) {
        continue
      }
      day.noReplyMs += waited
      day.noReplyCount += 1
      pushSegment(day, resolver, "waiting", from, event.at)
    }
  }
}

function summarize(rows: ActivityDay[]): ActivitySummary {
  const summary: ActivitySummary = {
    workedMs: 0,
    activeUsers: new Set(rows.map((row) => row.userKey)).size,
    sent: 0,
    noReplyMs: 0,
    noReplyCount: 0,
    breakMs: 0,
    breaks: 0,
    workingNow: new Set(
      rows.filter((row) => row.isLive).map((row) => row.userKey),
    ).size,
  }
  for (const row of rows) {
    summary.workedMs += row.workedMs
    summary.sent += row.sent
    summary.noReplyMs += row.noReplyMs
    summary.noReplyCount += row.noReplyCount
    summary.breakMs += row.breakMs
    summary.breaks += row.breaks
  }
  return summary
}
