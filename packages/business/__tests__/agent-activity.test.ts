import { describe, expect, it } from "vitest"
import { computeActivity } from "../src/agent-report/activity"

const MIN = 60_000
// 2026-12-27 00:00 in Asia/Dhaka (UTC+6).
const DAY = Date.UTC(2026, 11, 26, 18, 0, 0)
const at = (minutes: number) => DAY + minutes * MIN

const base = {
  timezone: "Asia/Dhaka",
  breakMinutes: 5,
  alertMinutes: 3,
  now: at(24 * 60),
  incoming: [],
}

const msg = (minutes: number, userKey = "u1", conversationId = "c1") => ({
  at: at(minutes),
  userKey,
  conversationId,
})

describe("computeActivity", () => {
  it("splits a day into worked time and breaks at the idle limit", () => {
    const { days, summary } = computeActivity({
      ...base,
      messages: [msg(600), msg(602), msg(606), msg(620), msg(621)],
    })

    expect(days).toHaveLength(1)
    const [day] = days
    expect(day?.date).toBe("2026-12-27")
    expect(day?.sent).toBe(5)
    // 600→602→606 (4 min apart at most) then 620→621.
    expect(day?.workedMs).toBe(7 * MIN)
    expect(day?.breaks).toBe(1)
    expect(day?.breakMs).toBe(14 * MIN)
    expect(day?.firstAt).toBe(at(600))
    expect(day?.lastAt).toBe(at(621))
    expect(day?.segments.map((s) => s.kind)).toEqual([
      "working",
      "break",
      "working",
    ])
    expect(summary.activeUsers).toBe(1)
    expect(summary.sent).toBe(5)
  })

  it("keeps users and local days apart", () => {
    const { days } = computeActivity({
      ...base,
      // 23:59 local on the 27th, then 00:01 local on the 28th.
      messages: [msg(1439), msg(1441), msg(700, "u2")],
    })
    expect(days.map((d) => `${d.userKey}:${d.date}`).sort()).toEqual([
      "u1:2026-12-27",
      "u1:2026-12-28",
      "u2:2026-12-27",
    ])
  })

  it("counts a customer who waited past the alert limit", () => {
    const { days } = computeActivity({
      ...base,
      messages: [msg(600, "u1", "other"), msg(602, "u1", "other"), msg(604)],
      incoming: [{ at: at(600), conversationId: "c1" }],
    })
    expect(days[0]?.noReplyCount).toBe(1)
    expect(days[0]?.noReplyMs).toBe(4 * MIN)
  })

  it("does not count a fast reply, or waiting that fell in a break", () => {
    const { days } = computeActivity({
      ...base,
      messages: [msg(600, "u1", "other"), msg(700), msg(701, "u1", "c2")],
      incoming: [
        // Asked during the 100-minute break: answered the moment work resumed.
        { at: at(610), conversationId: "c1" },
        { at: at(700), conversationId: "c2" },
      ],
    })
    expect(days[0]?.noReplyCount).toBe(0)
    expect(days[0]?.breaks).toBe(1)
  })

  it("marks a user live only just after their last message", () => {
    const live = computeActivity({
      ...base,
      now: at(601),
      messages: [msg(600)],
    })
    const idle = computeActivity({
      ...base,
      now: at(610),
      messages: [msg(600)],
    })
    expect(live.summary.workingNow).toBe(1)
    expect(idle.summary.workingNow).toBe(0)
  })
})
