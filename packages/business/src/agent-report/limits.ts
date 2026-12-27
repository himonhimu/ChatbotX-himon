// Dependency-free on purpose: the report filter bar (a client component)
// imports these through `@chatbotx.io/business/agent-report-limits` without
// pulling the server-only service into the browser bundle.

/** Longest date range one report may cover. */
export const AGENT_REPORT_MAX_DAYS = 92
/** A gap this long between two of a user's messages is a break. */
export const AGENT_REPORT_BREAK_MINUTES = 5
/** Default wait after which an unanswered customer counts as "no reply". */
export const AGENT_REPORT_DEFAULT_ALERT_MINUTES = 3
