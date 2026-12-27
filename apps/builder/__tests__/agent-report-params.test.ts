import { describe, expect, it } from "vitest"
import {
  buildReportQuery,
  parseReportParams,
  shiftRange,
  splitDuration,
} from "@/features/agent-reports/lib/params"

// 02:00 on 27 Dec in Dhaka, still 26 Dec in UTC.
const NOW = new Date("2026-12-26T20:00:00Z")

describe("parseReportParams", () => {
  it("defaults to today in the viewer's timezone", () => {
    const params = parseReportParams({}, "Asia/Dhaka", NOW)
    expect(params).toMatchObject({
      tab: "orders",
      from: "2026-12-27",
      to: "2026-12-27",
      alertMinutes: 3,
      adjusted: false,
    })
    expect(params.userKey).toBeUndefined()
  })

  it("orders a reversed range and caps an oversized one", () => {
    const reversed = parseReportParams(
      { from: "2026-12-20", to: "2026-12-10" },
      "UTC",
      NOW,
    )
    expect([reversed.from, reversed.to]).toEqual(["2026-12-10", "2026-12-20"])

    const huge = parseReportParams(
      { from: "2020-01-01", to: "2026-12-20" },
      "UTC",
      NOW,
    )
    expect(huge.to).toBe("2026-12-20")
    expect(huge.from).toBe("2026-09-20")
    expect(huge.adjusted).toBe(true)
  })

  it("ignores junk values", () => {
    const params = parseReportParams(
      { tab: "x", from: "2026-02-31", user: "1 or 1=1", alert: "0" },
      "UTC",
      NOW,
    )
    expect(params.tab).toBe("orders")
    expect(params.from).toBe("2026-12-26")
    expect(params.userKey).toBeUndefined()
    expect(params.alertMinutes).toBe(3)
    expect(params.adjusted).toBe(true)
  })
})

describe("report link helpers", () => {
  it("leaves defaults out of the query", () => {
    expect(
      buildReportQuery({
        tab: "activity",
        from: "2026-12-27",
        to: "2026-12-27",
        alertMinutes: 3,
      }),
    ).toBe("tab=activity&from=2026-12-27&to=2026-12-27")
  })

  it("moves a range by its own length", () => {
    expect(shiftRange({ from: "2026-12-01", to: "2026-12-07" }, -1)).toEqual({
      from: "2026-11-24",
      to: "2026-11-30",
    })
    expect(shiftRange({ from: "2026-12-31", to: "2026-12-31" }, 1)).toEqual({
      from: "2027-01-01",
      to: "2027-01-01",
    })
  })

  it("splits a duration into hours and minutes", () => {
    expect(splitDuration(8 * 3_600_000 + 8 * 60_000)).toEqual({
      hours: 8,
      minutes: "08",
    })
    expect(splitDuration(50 * 60_000)).toEqual({ hours: 0, minutes: "50" })
  })
})
