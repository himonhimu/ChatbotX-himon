import { uploader } from "@chatbotx.io/filesystem"
import { distributedStore, withCache } from "@chatbotx.io/redis"
import { BaseService } from "../base.service"
import { ChatbotXException } from "../errors"
import { logger } from "../logger"
import { assertPublicUrl } from "../net/ssrf-guard"
import {
  normalizePanelEndpoint,
  PANEL_ENDPOINT_DEFAULTS,
  PANEL_ENDPOINT_KEYS,
  PANEL_ENDPOINT_MAX,
  type PanelEndpoints,
  panelBaseUrl,
  panelEndpointUrl,
} from "./catalog"
import {
  type PanelOrder,
  type PanelState,
  parsePanelResponse,
  resolvePanelState,
} from "./normalize"

/** Where a workspace's order panel is, and which of its databases to read. */
export type OrderPanelSettings = {
  // The panel's main API link, e.g. `https://api.example.com`.
  baseUrl: string
  // Paths under the main link that differ from `PANEL_ENDPOINT_DEFAULTS`.
  endpoints?: PanelEndpoints
  // Sent as the `x-db-name` header.
  dbName: string
  // Orders placed from a chat: whether the panel texts the customer a
  // confirmation, and whether it does so through the Alpha SMS gateway.
  sendSms?: boolean
  alphaSms?: boolean
}

export const ORDER_PANEL_LIMITS = {
  baseUrl: 300,
  dbName: 64,
  endpoint: PANEL_ENDPOINT_MAX,
} as const

/** What the last panel check found for one order confirmation. */
export type OrderPanelCheck = {
  state: PanelState
  // The numbers that were looked up.
  phones: string[]
  // The best-fitting panel order, when there is one.
  orderId: number | null
  orderStatus: string | null
  orderTotal: number | null
  checkedAt: number
  // True when a person entered the order number themselves. Such a result is
  // kept as it is: later panel checks never overwrite it.
  manual?: boolean
  // True when the order was placed from this chat with "Place order".
  placed?: boolean
}

export type OrderPanelCheckInput = {
  messageId: string
  workspaceId: string
  amount: number
  at: number
  phones: string[]
}

const DB_NAME_RE = /^[A-Za-z0-9_.-]+$/
const TRAILING_SLASHES_RE = /\/+$/
const REQUEST_TIMEOUT_MS = 15_000
// Orders are checked a few at a time so one click cannot flood the panel.
const CHECK_CONCURRENCY = 5
const MAX_ORDERS_PER_RUN = 100
const CHECK_TTL_SECONDS = 30 * 24 * 60 * 60

// Kept in the bucket (outside `public/`) so it needs no table of its own and
// travels with a files backup.
const settingsKey = (workspaceId: string) =>
  `workspaces/${workspaceId}/order-panel/settings.json`
const settingsCacheKey = (workspaceId: string) =>
  // v2: the cached shape changed from one link to a main link + endpoints.
  `order-panel:settings:v2:${workspaceId}`
const checkKey = (messageId: string) => `order-panel:check:${messageId}`

const isMissingObject = (error: unknown): boolean => {
  const name = (error as { name?: string } | null)?.name
  return name === "NoSuchKey" || name === "NotFound"
}

/**
 * The main link and endpoint overrides of a saved value. Settings saved before
 * the main link existed hold one full "get orders" link instead: its part
 * before `/website-sales/` becomes the main link and the rest the check path.
 */
function readLinks(
  source: Record<string, unknown>,
): { baseUrl: string; endpoints: Record<string, unknown> } | null {
  if (typeof source.baseUrl === "string" && source.baseUrl.trim()) {
    const endpoints =
      typeof source.endpoints === "object" && source.endpoints !== null
        ? (source.endpoints as Record<string, unknown>)
        : {}
    return { baseUrl: source.baseUrl.trim(), endpoints }
  }
  if (typeof source.apiUrl === "string" && source.apiUrl.trim()) {
    try {
      const legacy = source.apiUrl.trim()
      const baseUrl = panelBaseUrl(legacy)
      const url = new URL(legacy)
      return {
        baseUrl,
        endpoints: {
          checkOrders: `${url.origin}${url.pathname}`.slice(baseUrl.length),
        },
      }
    } catch {
      return null
    }
  }
  return null
}

/** A well-formed value, or null when a field is missing or malformed. */
export function normalizeOrderPanelSettings(
  input: unknown,
): OrderPanelSettings | null {
  const source = (input ?? {}) as Record<string, unknown>
  const links = readLinks(source)
  const dbName = typeof source.dbName === "string" ? source.dbName.trim() : ""
  if (
    !(links && dbName) ||
    links.baseUrl.length > ORDER_PANEL_LIMITS.baseUrl ||
    dbName.length > ORDER_PANEL_LIMITS.dbName ||
    !DB_NAME_RE.test(dbName)
  ) {
    return null
  }
  let baseUrl: string
  try {
    const url = new URL(links.baseUrl)
    if (
      (url.protocol !== "https:" && url.protocol !== "http:") ||
      url.search ||
      url.hash
    ) {
      return null
    }
    baseUrl = `${url.origin}${url.pathname}`.replace(TRAILING_SLASHES_RE, "")
  } catch {
    return null
  }
  // Only what differs from the defaults is kept.
  const endpoints: PanelEndpoints = {}
  for (const key of PANEL_ENDPOINT_KEYS) {
    const path = normalizePanelEndpoint(links.endpoints[key])
    if (path === null) {
      return null
    }
    if (path && path !== PANEL_ENDPOINT_DEFAULTS[key]) {
      endpoints[key] = path
    }
  }
  return {
    baseUrl,
    dbName,
    ...(Object.keys(endpoints).length > 0 ? { endpoints } : {}),
    ...(source.sendSms === true ? { sendSms: true } : {}),
    ...(source.sendSms === true && source.alphaSms === true
      ? { alphaSms: true }
      : {}),
  }
}

/** The panel's orders for one phone number, or the one with an order number. */
export async function fetchPanelOrders(
  settings: OrderPanelSettings,
  param: "customer_phone" | "order_id",
  value: string,
): Promise<PanelOrder[]> {
  const url = panelEndpointUrl(settings, "checkOrders")
  url.searchParams.set(param, value)
  // The link is typed in by a workspace admin: never let it reach this
  // server's own network.
  await assertPublicUrl(url.toString(), "Order panel link")

  const response = await fetch(url, {
    headers: { "x-db-name": settings.dbName, Accept: "application/json" },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: "no-store",
    redirect: "error",
  })
  if (response.status === 404) {
    return []
  }
  if (!response.ok) {
    throw new Error(`Order panel answered ${response.status}`)
  }
  const text = await response.text()
  return text.trim() ? parsePanelResponse(JSON.parse(text)) : []
}

class OrderPanelService extends BaseService {
  /** The saved settings, or null when the panel is not set up. */
  async getSettings(workspaceId: string): Promise<OrderPanelSettings | null> {
    const key = settingsCacheKey(workspaceId)
    return await withCache(key, () => this.readSettings(workspaceId), {
      tags: [key],
    })
  }

  /**
   * Saves the settings; empty fields remove them. The caller must have
   * checked that the user may change this workspace's settings.
   */
  async saveSettings(
    workspaceId: string,
    input: {
      baseUrl: string
      endpoints?: PanelEndpoints
      dbName: string
      sendSms?: boolean
      alphaSms?: boolean
    },
  ): Promise<OrderPanelSettings | null> {
    const isEmpty = !(input.baseUrl.trim() || input.dbName.trim())
    const settings = normalizeOrderPanelSettings(input)
    if (!(settings || isEmpty)) {
      throw new ChatbotXException(
        "Invalid order panel settings",
        "invalidOrderPanelSettings",
        400,
      )
    }
    if (settings) {
      await uploader.putObject(
        settingsKey(workspaceId),
        JSON.stringify(settings),
        { ContentType: "application/json" },
      )
    } else {
      await uploader.deleteObject(settingsKey(workspaceId))
    }
    await this.invalidateCacheTags([settingsCacheKey(workspaceId)])
    await this.audit("update", "updated order panel settings")
    return settings
  }

  /** The stored result of the last check per order, keyed by message id. */
  async getChecks(
    messageIds: readonly string[],
  ): Promise<Record<string, OrderPanelCheck>> {
    if (messageIds.length === 0) {
      return {}
    }
    const found = await distributedStore.getAll<OrderPanelCheck>(
      messageIds.map(checkKey),
    )
    const checks: Record<string, OrderPanelCheck> = {}
    for (const messageId of messageIds) {
      const check = found[checkKey(messageId)]
      if (check) {
        checks[messageId] = check
      }
    }
    return checks
  }

  /**
   * Looks every order's numbers up in its workspace's panel and stores the
   * result. Orders of a workspace without panel settings are skipped.
   */
  async checkOrders(
    orders: readonly OrderPanelCheckInput[],
  ): Promise<{ checked: number; skipped: number }> {
    const batch = orders.slice(0, MAX_ORDERS_PER_RUN)
    const settingsByWorkspace = new Map<string, OrderPanelSettings | null>()
    for (const workspaceId of new Set(batch.map((o) => o.workspaceId))) {
      settingsByWorkspace.set(workspaceId, await this.getSettings(workspaceId))
    }

    // One chat often has several confirmations: ask once per number.
    const lookups = new Map<string, Promise<PanelOrder[] | null>>()
    const lookup = (
      workspaceId: string,
      settings: OrderPanelSettings,
      phone: string,
    ) => {
      const key = `${workspaceId}:${phone}`
      let pending = lookups.get(key)
      if (!pending) {
        pending = fetchPanelOrders(settings, "customer_phone", phone).catch(
          (error) => {
            logger.warn(
              { err: error, workspaceId },
              "Order panel lookup failed",
            )
            return null
          },
        )
        lookups.set(key, pending)
      }
      return pending
    }

    const existing = await this.getChecks(batch.map((o) => o.messageId))

    let checked = 0
    let skipped = 0
    const checkOne = async (order: OrderPanelCheckInput) => {
      const settings = settingsByWorkspace.get(order.workspaceId)
      if (!settings) {
        skipped += 1
        return
      }
      // An order number entered by hand stands; it still counts as checked.
      if (existing[order.messageId]?.manual) {
        checked += 1
        return
      }
      const results = await Promise.all(
        order.phones.map((phone) => lookup(order.workspaceId, settings, phone)),
      )
      const answered = results.filter((result) => result !== null)
      const check: OrderPanelCheck = {
        state: "error",
        phones: order.phones,
        orderId: null,
        orderStatus: null,
        orderTotal: null,
        checkedAt: Date.now(),
      }
      if (order.phones.length === 0 || answered.length > 0) {
        const byId = new Map<number, PanelOrder>()
        for (const found of answered.flat()) {
          byId.set(found.orderId, found)
        }
        const { state, best } = resolvePanelState(
          { phones: order.phones, orders: [...byId.values()] },
          { amount: order.amount, at: order.at },
        )
        check.state = state
        check.orderId = best?.orderId ?? null
        check.orderStatus = best?.status ?? null
        check.orderTotal = best?.totalAmount ?? null
      }
      await distributedStore.put(
        checkKey(order.messageId),
        check,
        CHECK_TTL_SECONDS,
      )
      checked += 1
    }

    for (let index = 0; index < batch.length; index += CHECK_CONCURRENCY) {
      await Promise.all(
        batch.slice(index, index + CHECK_CONCURRENCY).map(checkOne),
      )
    }
    return { checked, skipped }
  }

  /**
   * Ties an order confirmation to a panel order by its order number, entered
   * by a person who found it in the panel. The order is read from the panel
   * and stored as placed. Throws `orderPanelNotConfigured` or
   * `orderPanelOrderNotFound`.
   */
  async matchByOrderNumber(input: {
    workspaceId: string
    messageId: string
    orderId: number
    phones: string[]
  }): Promise<OrderPanelCheck> {
    const settings = await this.getSettings(input.workspaceId)
    if (!settings) {
      throw new ChatbotXException(
        "Order panel is not set up",
        "orderPanelNotConfigured",
        400,
      )
    }
    const orders = await fetchPanelOrders(
      settings,
      "order_id",
      String(input.orderId),
    )
    const order = orders.find((found) => found.orderId === input.orderId)
    if (!order) {
      throw new ChatbotXException(
        "Order not found in the panel",
        "orderPanelOrderNotFound",
        404,
      )
    }
    const check: OrderPanelCheck = {
      state: "matched",
      phones: input.phones,
      orderId: order.orderId,
      orderStatus: order.status,
      orderTotal: order.totalAmount,
      checkedAt: Date.now(),
      manual: true,
    }
    // No expiry: a hand-entered number is not something a re-check can redo.
    await distributedStore.put(checkKey(input.messageId), check)
    await this.audit("update", "matched an order to a panel order by number")
    return check
  }

  /** Removes a stored result, e.g. to undo a hand-entered order number. */
  async clearCheck(messageId: string): Promise<void> {
    await distributedStore.delete(checkKey(messageId))
  }

  private async readSettings(
    workspaceId: string,
  ): Promise<OrderPanelSettings | null> {
    try {
      const body = await uploader.getObject(settingsKey(workspaceId))
      return normalizeOrderPanelSettings(JSON.parse(body.toString("utf8")))
    } catch (error) {
      if (isMissingObject(error)) {
        return null
      }
      throw error
    }
  }
}

export const orderPanelService = new OrderPanelService()
