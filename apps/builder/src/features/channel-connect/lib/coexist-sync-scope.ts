import { isValid, parse } from "date-fns"
import {
  COEXIST_SYNC_MAX_CONVERSATIONS,
  COEXIST_SYNC_MIN_CONVERSATIONS,
  type CoexistSyncMode,
  type CoexistSyncScope,
} from "../schema/coexist"

/** The format the picker's "sync from" date field stores (a local calendar day). */
export const COEXIST_SYNC_SINCE_FORMAT = "yyyy-MM-dd"

/** The picker form's raw sync-scope fields, before they become a `CoexistSyncScope`. */
export type CoexistSyncScopeFormValues = {
  syncMode: CoexistSyncMode
  syncConversationLimit?: number
  /** `COEXIST_SYNC_SINCE_FORMAT`, in the operator's own timezone. */
  syncSince?: string
}

/** A whole number inside the "last N conversations" bounds. */
export function isValidConversationLimit(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= COEXIST_SYNC_MIN_CONVERSATIONS &&
    value <= COEXIST_SYNC_MAX_CONVERSATIONS
  )
}

/**
 * The start of the picked local day, or `null` when the field is empty,
 * malformed, or not yet in the past (today from 00:00 is allowed — only a
 * future day is rejected).
 */
export function parseSyncSince(
  value: string | undefined,
  now: Date = new Date(),
): Date | null {
  if (!value) {
    return null
  }
  const parsed = parse(value, COEXIST_SYNC_SINCE_FORMAT, now)
  if (!isValid(parsed) || parsed.getTime() >= now.getTime()) {
    return null
  }
  return parsed
}

/**
 * The scope the connect flow sends with each syncing row. `null` when the
 * fields do not describe a valid scope yet — the form's validation blocks
 * submit in that case, so a caller only sees `null` for an incomplete form.
 */
export function toCoexistSyncScope(
  values: CoexistSyncScopeFormValues,
  now: Date = new Date(),
): CoexistSyncScope | null {
  if (values.syncMode === "recent") {
    return isValidConversationLimit(values.syncConversationLimit)
      ? { mode: "recent", conversationLimit: values.syncConversationLimit }
      : null
  }
  if (values.syncMode === "since") {
    const since = parseSyncSince(values.syncSince, now)
    return since ? { mode: "since", since } : null
  }
  return { mode: "all" }
}
