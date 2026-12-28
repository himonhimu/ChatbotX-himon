import type { OrderPanelCheck, PanelState } from "@chatbotx.io/business"
import { describe, expect, it } from "vitest"
import {
  countPanelFilters,
  matchesPanelFilter,
} from "@/features/agent-reports/lib/panel-filter"
import {
  buildReportQuery,
  parseReportParams,
} from "@/features/agent-reports/lib/params"

const check = (state: PanelState): OrderPanelCheck => ({
  state,
  phones: [],
  orderId: null,
  orderStatus: null,
  orderTotal: null,
  checkedAt: 0,
})

describe("panel filter", () => {
  it("counts every order in exactly one of fetched / not fetched", () => {
    const counts = countPanelFilters([
      check("matched"),
      check("matched"),
      check("partial"),
      check("no_match"),
      check("no_order"),
      check("no_number"),
      check("error"),
      undefined,
    ])
    expect(counts).toEqual({
      matched: 2,
      partial: 1,
      notMatched: 3,
      fetched: 6,
      notFetched: 2,
    })
    expect(counts.matched + counts.partial + counts.notMatched).toBe(
      counts.fetched,
    )
  })

  it("treats a failed lookup as not fetched", () => {
    expect(matchesPanelFilter(check("error"), "notFetched")).toBe(true)
    expect(matchesPanelFilter(check("error"), "notMatched")).toBe(false)
  })
})

describe("panel filter in the report URL", () => {
  it("round-trips through the query string", () => {
    const params = parseReportParams(
      { tab: "orders", from: "2026-12-27", to: "2026-12-27", panel: "partial" },
      "Asia/Dhaka",
    )
    expect(params.panelFilter).toBe("partial")
    expect(buildReportQuery(params)).toContain("panel=partial")
    expect(
      buildReportQuery({ ...params, panelFilter: undefined }),
    ).not.toContain("panel=")
  })

  it("ignores an unknown value and drops the filter on the activity tab", () => {
    const params = parseReportParams({ panel: "bogus" }, "Asia/Dhaka")
    expect(params.panelFilter).toBeUndefined()
    expect(
      buildReportQuery({ ...params, tab: "activity", panelFilter: "matched" }),
    ).not.toContain("panel=")
  })
})
