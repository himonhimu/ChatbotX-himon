import type { OrderPanelCheck } from "@chatbotx.io/business"

/**
 * The groups the "Latest orders" table can be narrowed to:
 * - `matched`    placed in the panel (amount and date fit)
 * - `partial`    an order exists but only amount or date fits
 * - `notMatched` looked up, and nothing fits (or there was no number)
 * - `fetched`    looked up in the panel, whatever the result
 * - `notFetched` never looked up, or the last lookup failed
 */
export const PANEL_FILTERS = [
  "matched",
  "partial",
  "notMatched",
  "fetched",
  "notFetched",
] as const
export type PanelFilter = (typeof PANEL_FILTERS)[number]

const isFetched = (check: OrderPanelCheck | undefined): boolean =>
  check !== undefined && check.state !== "error"

export function matchesPanelFilter(
  check: OrderPanelCheck | undefined,
  filter: PanelFilter,
): boolean {
  switch (filter) {
    case "matched":
      return check?.state === "matched"
    case "partial":
      return check?.state === "partial"
    case "notMatched":
      return (
        check?.state === "no_match" ||
        check?.state === "no_order" ||
        check?.state === "no_number"
      )
    case "fetched":
      return isFetched(check)
    default:
      return !isFetched(check)
  }
}

/** How many of `checks` (one per order, undefined when unchecked) fall in each group. */
export function countPanelFilters(
  checks: readonly (OrderPanelCheck | undefined)[],
): Record<PanelFilter, number> {
  const counts = {
    matched: 0,
    partial: 0,
    notMatched: 0,
    fetched: 0,
    notFetched: 0,
  }
  for (const check of checks) {
    for (const filter of PANEL_FILTERS) {
      if (matchesPanelFilter(check, filter)) {
        counts[filter] += 1
      }
    }
  }
  return counts
}
