import { uploader } from "@chatbotx.io/filesystem"
import { distributedLock } from "@chatbotx.io/redis"
import { BaseService } from "../base.service"

/** Why an order confirmation was taken out of the orders report, and by whom. */
export type OrderExclusion = {
  note: string
  excludedAt: number
  // Display name of the person who excluded it; null when unknown.
  excludedBy: string | null
}

export const ORDER_EXCLUSION_NOTE_MAX = 200
// Oldest entries are dropped past this, so the file cannot grow without end.
const MAX_ENTRIES = 5000
const LOCK_SECONDS = 10

// Kept in the bucket (outside `public/`) so it needs no table of its own and
// travels with a files backup. One file per workspace, keyed by message id.
const storageKey = (workspaceId: string) =>
  `workspaces/${workspaceId}/reports/excluded-orders.json`

const isMissingObject = (error: unknown): boolean => {
  const name = (error as { name?: string } | null)?.name
  return name === "NoSuchKey" || name === "NotFound"
}

/** Coerces stored JSON into well-formed entries; anything malformed is dropped. */
export function normalizeOrderExclusions(
  input: unknown,
): Record<string, OrderExclusion> {
  const result: Record<string, OrderExclusion> = {}
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return result
  }
  for (const [messageId, value] of Object.entries(input)) {
    const entry = (value ?? {}) as Record<string, unknown>
    if (
      typeof entry.note !== "string" ||
      typeof entry.excludedAt !== "number"
    ) {
      continue
    }
    result[messageId] = {
      note: entry.note.slice(0, ORDER_EXCLUSION_NOTE_MAX),
      excludedAt: entry.excludedAt,
      excludedBy:
        typeof entry.excludedBy === "string" ? entry.excludedBy : null,
    }
  }
  return result
}

class OrderExclusionService extends BaseService {
  /** Every excluded order of a workspace, keyed by message id. */
  async list(workspaceId: string): Promise<Record<string, OrderExclusion>> {
    try {
      const body = await uploader.getObject(storageKey(workspaceId))
      return normalizeOrderExclusions(JSON.parse(body.toString("utf8")))
    } catch (error) {
      if (isMissingObject(error)) {
        return {}
      }
      throw error
    }
  }

  /**
   * Takes an order out of the report. The caller must have checked that the
   * user may see this workspace's reports.
   */
  async exclude(input: {
    workspaceId: string
    messageId: string
    note: string
    excludedBy: string | null
  }): Promise<void> {
    await this.change(input.workspaceId, (entries) => {
      entries[input.messageId] = {
        note: input.note.trim().slice(0, ORDER_EXCLUSION_NOTE_MAX),
        excludedAt: Date.now(),
        excludedBy: input.excludedBy,
      }
    })
    await this.audit("update", "excluded an order from the orders report")
  }

  /** Puts an excluded order back into the report. */
  async restore(input: {
    workspaceId: string
    messageId: string
  }): Promise<void> {
    await this.change(input.workspaceId, (entries) => {
      delete entries[input.messageId]
    })
    await this.audit("update", "restored an order to the orders report")
  }

  // Read-modify-write of one small file: serialized per workspace so two
  // people excluding at the same moment cannot overwrite each other.
  private async change(
    workspaceId: string,
    apply: (entries: Record<string, OrderExclusion>) => void,
  ): Promise<void> {
    await distributedLock.runExclusive({
      key: `order-exclusions:${workspaceId}`,
      timeoutInSeconds: LOCK_SECONDS,
      fn: async () => {
        const entries = await this.list(workspaceId)
        apply(entries)
        const kept = Object.entries(entries)
          .sort(([, a], [, b]) => b.excludedAt - a.excludedAt)
          .slice(0, MAX_ENTRIES)
        await uploader.putObject(
          storageKey(workspaceId),
          JSON.stringify(Object.fromEntries(kept)),
          { ContentType: "application/json" },
        )
      },
    })
  }
}

export const orderExclusionService = new OrderExclusionService()
