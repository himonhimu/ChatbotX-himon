import { uploader } from "@chatbotx.io/filesystem"
import { distributedLock, withCache } from "@chatbotx.io/redis"
import { BaseService } from "../base.service"

export const PANEL_USER_LIMITS = { users: 500, id: 2_000_000_000 } as const

const USER_ID_RE = /^\d{1,20}$/
const LOCK_SECONDS = 10

// Kept next to the panel settings, but in its own file: a person's panel user
// id is set from Team users and must not depend on the panel link being saved.
const storageKey = (workspaceId: string) =>
  `workspaces/${workspaceId}/order-panel/panel-users.json`
const cacheKey = (workspaceId: string) => `order-panel:users:${workspaceId}`

const isMissingObject = (error: unknown): boolean => {
  const name = (error as { name?: string } | null)?.name
  return name === "NoSuchKey" || name === "NotFound"
}

const isPanelUserId = (value: unknown): value is number =>
  Number.isInteger(value) &&
  (value as number) > 0 &&
  (value as number) <= PANEL_USER_LIMITS.id

/** Well-formed "team member → panel user id" pairs; anything else is dropped. */
export function normalizePanelUserIds(input: unknown): Record<string, number> {
  if (typeof input !== "object" || input === null) {
    return {}
  }
  const pairs = Object.entries(input as Record<string, unknown>).filter(
    (pair): pair is [string, number] =>
      USER_ID_RE.test(pair[0]) && isPanelUserId(pair[1]),
  )
  return Object.fromEntries(pairs.slice(0, PANEL_USER_LIMITS.users))
}

/**
 * Each team member's own user id in the workspace's order panel, so the panel
 * shows who placed an order. The caller must have checked that the person
 * asking may manage the member(s) involved.
 */
class PanelUserService extends BaseService {
  /** Panel user id per team member's user id. */
  async list(workspaceId: string): Promise<Record<string, number>> {
    const key = cacheKey(workspaceId)
    return await withCache(key, () => this.read(workspaceId), { tags: [key] })
  }

  /** Sets one person's panel user id; null removes it. */
  async set(input: {
    workspaceId: string
    userId: string
    panelUserId: number | null
  }): Promise<void> {
    await this.change(input.workspaceId, (entries) => {
      if (input.panelUserId === null) {
        delete entries[input.userId]
      } else {
        entries[input.userId] = input.panelUserId
      }
    })
  }

  /**
   * Sets several people at once (null removes); people not named keep theirs.
   */
  async setMany(
    workspaceId: string,
    values: Record<string, number | null>,
  ): Promise<void> {
    await this.change(workspaceId, (entries) => {
      for (const [userId, panelUserId] of Object.entries(values)) {
        if (panelUserId === null) {
          delete entries[userId]
        } else {
          entries[userId] = panelUserId
        }
      }
    })
  }

  // Read-modify-write of one small file: serialized per workspace so two
  // people saving at the same moment cannot overwrite each other.
  private async change(
    workspaceId: string,
    apply: (entries: Record<string, number>) => void,
  ): Promise<void> {
    await distributedLock.runExclusive({
      key: `order-panel-users:${workspaceId}`,
      timeoutInSeconds: LOCK_SECONDS,
      fn: async () => {
        const entries = await this.read(workspaceId)
        apply(entries)
        await uploader.putObject(
          storageKey(workspaceId),
          JSON.stringify(normalizePanelUserIds(entries)),
          { ContentType: "application/json" },
        )
      },
    })
    await this.invalidateCacheTags([cacheKey(workspaceId)])
    await this.audit("update", "updated order panel user ids")
  }

  private async read(workspaceId: string): Promise<Record<string, number>> {
    try {
      const body = await uploader.getObject(storageKey(workspaceId))
      return normalizePanelUserIds(JSON.parse(body.toString("utf8")))
    } catch (error) {
      if (isMissingObject(error)) {
        return {}
      }
      throw error
    }
  }
}

export const panelUserService = new PanelUserService()
