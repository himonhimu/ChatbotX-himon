import { agentReportRepository } from "@chatbotx.io/database/repositories"
import { distributedLock, withCache } from "@chatbotx.io/redis"
import { BaseService } from "../base.service"
import { ChatbotXException } from "../errors"
import { logger } from "../logger"
import { assertPublicUrl } from "../net/ssrf-guard"
import { type OrderDetails, pickOrderDetails } from "./address"
import {
  buildPlaceOrderBody,
  type PanelDistrict,
  type PanelEndpointKey,
  type PanelOrderItem,
  type PanelProduct,
  type PanelVariant,
  type PlaceOrderLine,
  type PlaceOrderSource,
  panelEndpointUrl,
  parsePanelDistricts,
  parsePanelOrderItems,
  parsePanelProducts,
  parsePanelVariants,
  parsePlacedOrderId,
  type ResolvedOrderLine,
  searchPanelProducts,
} from "./catalog"
import { type ChatConversion, markChatConverted } from "./converted"
import type { PanelOrder } from "./normalize"
import { panelUserService } from "./panel-users"
import { collectOrderPhones, normalizeBdPhone } from "./phones"
import { placedOrderService } from "./placed"
import {
  fetchPanelOrders,
  type OrderPanelSettings,
  orderPanelService,
} from "./service"

export const PLACE_ORDER_LIMITS = {
  lines: 30,
  quantity: 999,
  amount: 10_000_000,
  name: 120,
  address: 500,
  note: 500,
  search: 80,
} as const

export type PlaceOrderInput = {
  workspaceId: string
  // The chat the order is for; the order number is remembered against it.
  conversationId: string
  // Who is placing it; sent to the panel as their panel user, when one is set.
  actorUserId: string
  name: string
  phone: string
  address: string
  districtId: number
  deliveryCharge: number
  discount: number
  advance: number
  note: string
  source: PlaceOrderSource
  lines: PlaceOrderLine[]
}

const REQUEST_TIMEOUT_MS = 20_000
const PRODUCT_CACHE_SECONDS = 120
const DISTRICT_CACHE_SECONDS = 24 * 60 * 60
const PRODUCT_RESULTS = 40
const CUSTOMER_ORDERS = 10
const PHONE_LOOKBACK_DAYS = 60
const PHONE_MESSAGE_LIMIT = 200
// How many of those messages are read for a name and an address.
const DETAIL_MESSAGES = 40
// Long enough to cover one slow panel answer: a second click on "Place order"
// for the same number waits its turn instead of placing a twin.
const PLACE_LOCK_SECONDS = 30
const PANEL_MESSAGE_MAX = 300

const notConfigured = () =>
  new ChatbotXException(
    "Order panel is not set up",
    "orderPanelNotConfigured",
    400,
  )
const invalid = (message: string) =>
  new ChatbotXException(message, "orderPanelInvalidOrder", 400)

async function panelRequest(
  settings: OrderPanelSettings,
  endpoint: PanelEndpointKey,
  options: {
    query?: Record<string, string>
    body?: unknown
  } = {},
): Promise<Response> {
  const url = panelEndpointUrl(settings, endpoint)
  for (const [key, value] of Object.entries(options.query ?? {})) {
    url.searchParams.set(key, value)
  }
  // The link is typed in by a workspace admin: never let it reach this
  // server's own network.
  await assertPublicUrl(url.toString(), "Order panel link")
  return await fetch(url, {
    method: options.body === undefined ? "GET" : "POST",
    headers: {
      "x-db-name": settings.dbName,
      Accept: "application/json",
      ...(options.body === undefined
        ? {}
        : { "Content-Type": "application/json" }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    cache: "no-store",
    redirect: "error",
  })
}

async function panelGet(
  settings: OrderPanelSettings,
  endpoint: PanelEndpointKey,
  query?: Record<string, string>,
): Promise<unknown> {
  const response = await panelRequest(settings, endpoint, { query })
  if (response.status === 404) {
    return []
  }
  if (!response.ok) {
    throw new Error(`Order panel answered ${response.status}`)
  }
  const text = await response.text()
  return text.trim() ? JSON.parse(text) : []
}

/**
 * Placing orders in a workspace's order panel from a chat: its catalog, its
 * districts, a customer's earlier orders and the order itself. Uses the same
 * panel link and database name as the report's order check.
 */
class OrderPanelShopService extends BaseService {
  async isConfigured(workspaceId: string): Promise<boolean> {
    return (await orderPanelService.getSettings(workspaceId)) !== null
  }

  /**
   * What a chat already says about the order: the phone numbers to offer
   * (the contact's own, then the ones written in the chat) and the name,
   * address, district and delivery charge read from its messages. Empty when
   * the chat is not in this workspace.
   */
  async readConversation(input: {
    workspaceId: string
    conversationId: string
  }): Promise<{ phones: string[]; details: OrderDetails | null }> {
    const contact =
      await agentReportRepository.findConversationContactPhone(input)
    if (!contact) {
      return { phones: [], details: null }
    }
    const now = Date.now()
    const messages = await agentReportRepository.listPhoneMessages({
      conversationIds: [input.conversationId],
      from: new Date(now - PHONE_LOOKBACK_DAYS * 86_400_000),
      to: new Date(now + 60_000),
      limit: PHONE_MESSAGE_LIMIT,
    })
    return {
      phones: collectOrderPhones({
        slipText: "",
        contactPhone: contact.phoneNumber,
        chatTexts: messages.map((message) => message.text),
      }),
      details: pickOrderDetails(
        messages.slice(0, DETAIL_MESSAGES).map((message) => ({
          text: message.text,
          fromAgent: !message.incoming,
        })),
      ),
    }
  }

  async listDistricts(workspaceId: string): Promise<PanelDistrict[]> {
    const settings = await this.requireSettings(workspaceId)
    return await withCache(
      `order-panel:districts:${workspaceId}:${settings.dbName}`,
      async () => parsePanelDistricts(await panelGet(settings, "districts")),
      // A failed or empty read must not hide the districts for a day.
      {
        ttl: DISTRICT_CACHE_SECONDS,
        ttlFor: (districts) => (districts.length === 0 ? 30 : undefined),
      },
    )
  }

  /** Active products whose name or code matches the search (all when empty). */
  async searchProducts(
    workspaceId: string,
    search: string,
  ): Promise<PanelProduct[]> {
    const products = await this.listProducts(workspaceId)
    return searchPanelProducts(products, search, PRODUCT_RESULTS)
  }

  async listVariants(
    workspaceId: string,
    productId: number,
  ): Promise<PanelVariant[]> {
    const settings = await this.requireSettings(workspaceId)
    return parsePanelVariants(
      await panelGet(settings, "variants", {
        product_id: String(productId),
        is_active: "1",
      }),
    )
  }

  /** The customer's latest orders in the panel, newest first. */
  async listCustomerOrders(
    workspaceId: string,
    phone: string,
  ): Promise<PanelOrder[]> {
    const settings = await this.requireSettings(workspaceId)
    const normalized = normalizeBdPhone(phone)
    if (!normalized) {
      return []
    }
    const orders = await fetchPanelOrders(
      settings,
      "customer_phone",
      normalized,
    )
    return orders
      .sort((a, b) => b.orderId - a.orderId)
      .slice(0, CUSTOMER_ORDERS)
  }

  async listOrderItems(
    workspaceId: string,
    orderId: number,
  ): Promise<PanelOrderItem[]> {
    const settings = await this.requireSettings(workspaceId)
    return parsePanelOrderItems(
      await panelGet(settings, "orderItems", {
        order_id: String(orderId),
      }),
    )
  }

  /**
   * Places the order in the panel and returns its order number. Products,
   * variants and the district are read from the panel again, so only ids,
   * quantities and the agreed unit prices are taken from the caller. Throws
   * `orderPanelNotConfigured`, `orderPanelInvalidOrder` or
   * `orderPanelRejected` (the panel's own message).
   */
  async placeOrder(
    input: PlaceOrderInput,
  ): Promise<{ orderId: number; conversion: ChatConversion }> {
    const settings = await this.requireSettings(input.workspaceId)
    const phone = normalizeBdPhone(input.phone)
    if (!phone) {
      throw invalid("Invalid phone number")
    }
    if (!(input.name.trim() && input.address.trim())) {
      throw invalid("Name and address are required")
    }
    if (
      input.lines.length === 0 ||
      input.lines.length > PLACE_ORDER_LIMITS.lines
    ) {
      throw invalid("An order needs between 1 and 30 products")
    }
    const chat = await agentReportRepository.findConversationContactPhone({
      workspaceId: input.workspaceId,
      conversationId: input.conversationId,
    })
    if (!chat) {
      throw invalid("Unknown conversation")
    }
    const district = (await this.listDistricts(input.workspaceId)).find(
      (candidate) => candidate.districtId === input.districtId,
    )
    if (!district) {
      throw invalid("Unknown district")
    }
    const lines = await this.resolveLines(input.workspaceId, input.lines)
    const panelUserIds = await panelUserService.list(input.workspaceId)

    const body = buildPlaceOrderBody({
      customer: {
        name: input.name,
        phone,
        address: input.address,
        districtId: district.districtId,
        divisionId: district.divisionId,
      },
      charges: {
        deliveryCharge: input.deliveryCharge,
        discount: input.discount,
        advance: input.advance,
        note: input.note,
        source: input.source,
        adminUserId: panelUserIds[input.actorUserId] ?? null,
        sendSms: settings.sendSms,
        alphaSms: settings.alphaSms,
      },
      lines,
      now: Date.now(),
    })

    const orderId = await distributedLock.runExclusive({
      key: `order-panel:place:${input.workspaceId}:${phone}`,
      timeoutInSeconds: PLACE_LOCK_SECONDS,
      fn: () => this.send(settings, body, input.workspaceId),
    })
    await this.audit("create", `placed order #${orderId} in the order panel`)
    // The order exists now: failing to note it must not look like a failed
    // order, or it would be placed a second time.
    const productsTotal = lines.reduce(
      (sum, line) => sum + line.quantity * line.unitPrice,
      0,
    )
    await placedOrderService
      .record(input.conversationId, {
        orderId,
        at: Date.now(),
        userId: input.actorUserId,
        total: productsTotal,
        phone,
      })
      .catch((error) => {
        logger.error(
          { err: error, orderId, conversationId: input.conversationId },
          "Could not remember a placed panel order",
        )
      })
    const conversion = await markChatConverted({
      workspaceId: input.workspaceId,
      conversationId: input.conversationId,
      orderId,
      productsTotal,
      discount: input.discount,
    })
    return { orderId, conversion }
  }

  private async send(
    settings: OrderPanelSettings,
    body: unknown,
    workspaceId: string,
  ): Promise<number> {
    const response = await panelRequest(settings, "placeOrder", {
      query: { order_from: "admin_panel" },
      body,
    })
    const text = await response.text()
    let parsed: unknown = null
    try {
      parsed = JSON.parse(text)
    } catch {
      // The panel answers errors as plain text.
    }
    const orderId = response.ok ? parsePlacedOrderId(parsed) : null
    if (!orderId) {
      logger.warn(
        { workspaceId, status: response.status },
        "Order panel refused an order",
      )
      const message =
        typeof parsed === "object" && parsed !== null && "message" in parsed
          ? String((parsed as { message: unknown }).message)
          : text
      throw new ChatbotXException(
        message.trim().slice(0, PANEL_MESSAGE_MAX) ||
          `Order panel answered ${response.status}`,
        "orderPanelRejected",
        502,
      )
    }
    return orderId
  }

  private async resolveLines(
    workspaceId: string,
    lines: readonly PlaceOrderLine[],
  ): Promise<ResolvedOrderLine[]> {
    const products = new Map(
      (await this.listProducts(workspaceId)).map((product) => [
        product.productId,
        product,
      ]),
    )
    const variants = new Map<number, Promise<PanelVariant[]>>()
    const variantsOf = (productId: number) => {
      let pending = variants.get(productId)
      if (!pending) {
        pending = this.listVariants(workspaceId, productId)
        variants.set(productId, pending)
      }
      return pending
    }

    return await Promise.all(
      lines.map(async (line): Promise<ResolvedOrderLine> => {
        const product = products.get(line.productId)
        if (!product) {
          throw invalid("A product is no longer in the catalog")
        }
        if (!product.hasVariants) {
          return {
            ...line,
            varianceId: 0,
            hasVariants: false,
            listPrice: product.price,
            offerPrice: product.offerPrice,
            specName: null,
          }
        }
        const variant = (await variantsOf(product.productId)).find(
          (candidate) => candidate.varianceId === line.varianceId,
        )
        if (!variant) {
          throw invalid("A product variant is no longer in the catalog")
        }
        return {
          ...line,
          hasVariants: true,
          listPrice: variant.price,
          offerPrice: variant.offerPrice,
          specName: variant.name,
        }
      }),
    )
  }

  private async listProducts(workspaceId: string): Promise<PanelProduct[]> {
    const settings = await this.requireSettings(workspaceId)
    return await withCache(
      `order-panel:products:v3:${workspaceId}:${settings.dbName}`,
      async () =>
        parsePanelProducts(
          await panelGet(settings, "products", {
            only_active: "true",
          }),
          settings.baseUrl,
        ),
      { ttl: PRODUCT_CACHE_SECONDS },
    )
  }

  private async requireSettings(
    workspaceId: string,
  ): Promise<OrderPanelSettings> {
    const settings = await orderPanelService.getSettings(workspaceId)
    if (!settings) {
      throw notConfigured()
    }
    return settings
  }
}

export const orderPanelShopService = new OrderPanelShopService()
