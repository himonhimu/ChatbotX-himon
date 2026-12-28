// Pure helpers only: this file is also imported by browser code (through the
// `./order-panel-catalog` export), so it must not pull in anything server-side.
type Raw = Record<string, unknown>

const SPACES_RE = /\s+/
const SLUG_SEPARATORS_RE = /[-_]+/g

/** Where an order came from, as the panel names its sources. */
export const PLACE_ORDER_SOURCES = [
  "messenger",
  "whatsapp",
  "instagram",
  "tiktok",
  "phone_call",
] as const
export type PlaceOrderSource = (typeof PLACE_ORDER_SOURCES)[number]

/** A product of the order panel's catalog, reduced to what an order needs. */
export type PanelProduct = {
  productId: number
  code: string | null
  name: string
  // The product's link name on the shop, e.g. `girls-winter-combo`.
  slug: string | null
  category: string | null
  // Link of the product's picture, when it has one.
  imageUrl: string | null
  // List price and the discounted price (0 when there is none).
  price: number
  offerPrice: number
  hasVariants: boolean
  stockOut: boolean
}

export type PanelVariant = {
  varianceId: number
  name: string
  price: number
  offerPrice: number
}

export type PanelDistrict = {
  districtId: number
  divisionId: number
  name: string
}

export type PanelOrderItem = {
  // Unique within one order's list.
  id: string
  name: string
  variant: string | null
  quantity: number
  salePrice: number
}

/** One line of an order being placed, as the person entered it. */
export type PlaceOrderLine = {
  productId: number
  // 0 for a product without variants.
  varianceId: number
  quantity: number
  // What the customer pays per unit; may differ from the catalog price.
  unitPrice: number
}

/** A line with its catalog facts filled in by the server. */
export type ResolvedOrderLine = PlaceOrderLine & {
  hasVariants: boolean
  listPrice: number
  offerPrice: number
  specName: string | null
}

export type PlaceOrderCustomer = {
  name: string
  phone: string
  address: string
  districtId: number
  divisionId: number
}

export type PlaceOrderCharges = {
  deliveryCharge: number
  discount: number
  advance: number
  note: string
  source: string
  // The panel's user id of the person placing the order, when it is known.
  adminUserId?: number | null
  sendSms?: boolean
  alphaSms?: boolean
}

const num = (value: unknown): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : 0
}
const str = (value: unknown): string | null =>
  typeof value === "string" && value.trim() ? value.trim() : null
const flag = (value: unknown): boolean =>
  value === 1 || value === true || value === "1"
const id = (value: unknown): number | null => {
  const parsed = Number(value)
  return Number.isInteger(parsed) && parsed > 0 ? parsed : null
}

/** The panel answers with a list, or `{ data: [...] }` on some versions. */
function rows(body: unknown): Raw[] {
  const data = (body as Raw | null)?.data
  let list: unknown[] = []
  if (Array.isArray(body)) {
    list = body
  } else if (Array.isArray(data)) {
    list = data
  }
  return list.filter(
    (row): row is Raw => typeof row === "object" && row !== null,
  )
}

function compact<T>(list: (T | null)[]): T[] {
  return list.filter((item): item is T => item !== null)
}

// Where the panel serves product pictures from, under its main link.
const PRODUCT_IMAGE_FOLDER = "productimages"

/** The link of a product picture, or null without a file name or a base. */
export function panelProductImageUrl(
  baseUrl: string | null | undefined,
  fileName: unknown,
): string | null {
  const name = str(fileName)
  if (!(baseUrl && name) || name.includes("/") || name.includes("\\")) {
    return null
  }
  const base = baseUrl.replace(TRAILING_SLASHES_RE, "")
  // Encoded as stored: some file names hold a literal "%20".
  return `${base}/${PRODUCT_IMAGE_FOLDER}/${encodeURIComponent(name)}`
}

/**
 * The list price to show struck through next to what is charged, or null when
 * there is no lower offer price.
 */
export const cutPrice = (item: {
  price: number
  offerPrice: number
}): number | null =>
  item.offerPrice > 0 && item.offerPrice < item.price ? item.price : null

export function parsePanelProducts(
  body: unknown,
  baseUrl?: string | null,
): PanelProduct[] {
  return compact(
    rows(body).map((raw) => {
      const productId = id(raw.product_id)
      const name = str(raw.product_name_en) ?? str(raw.product_name_bn)
      if (!(productId && name)) {
        return null
      }
      return {
        productId,
        code: raw.product_code == null ? null : String(raw.product_code),
        name,
        slug: str(raw.slug),
        category: str(raw.category_name),
        imageUrl: panelProductImageUrl(baseUrl, raw.product_image_name),
        price: num(raw.selling_price),
        offerPrice: num(raw.offerPrice ?? raw.offer_price),
        hasVariants: flag(raw.has_variance),
        stockOut: flag(raw.is_stock_out),
      }
    }),
  )
}

export function parsePanelVariants(body: unknown): PanelVariant[] {
  return compact(
    rows(body).map((raw) => {
      const varianceId = id(raw.variance_id)
      if (!varianceId) {
        return null
      }
      return {
        varianceId,
        name: str(raw.variance_name) ?? String(varianceId),
        price: num(raw.price),
        offerPrice: num(raw.offer_price),
      }
    }),
  )
}

export function parsePanelDistricts(body: unknown): PanelDistrict[] {
  return compact(
    rows(body).map((raw) => {
      const districtId = id(raw.district_id)
      const divisionId = id(raw.division_id)
      const name = str(raw.district_name)
      return districtId && divisionId && name
        ? { districtId, divisionId, name }
        : null
    }),
  ).sort((a, b) => a.name.localeCompare(b.name))
}

export function parsePanelOrderItems(body: unknown): PanelOrderItem[] {
  return rows(body).map((raw, index) => ({
    id: String(raw.sales_items_id ?? raw.order_item_id ?? `row-${index}`),
    name: str(raw.product_name_en) ?? `#${num(raw.product_id)}`,
    variant: str(raw.spec_name) ?? str(raw.variance_name),
    quantity: num(raw.quantity),
    salePrice: num(raw.sale_price),
  }))
}

/** The price charged when nobody changes it: the offer price when there is one. */
export const defaultUnitPrice = (item: {
  price: number
  offerPrice: number
}): number => (item.offerPrice > 0 ? item.offerPrice : item.price)

/**
 * Products whose name, slug, category or code contains every word of the
 * search. A slug matches typed with its dashes or with spaces instead.
 */
export function searchPanelProducts(
  products: readonly PanelProduct[],
  search: string,
  limit: number,
): PanelProduct[] {
  const words = search.toLowerCase().split(SPACES_RE).filter(Boolean)
  const found = products.filter((product) => {
    const slug = product.slug ?? ""
    const haystack = [
      product.name,
      slug,
      slug.replace(SLUG_SEPARATORS_RE, " "),
      product.category ?? "",
      product.code ?? "",
    ]
      .join(" ")
      .toLowerCase()
    return words.every((word) => haystack.includes(word))
  })
  return found.slice(0, limit)
}

/** The panel calls this app makes, and where each lives unless changed. */
export const PANEL_ENDPOINT_DEFAULTS = {
  checkOrders: "website-sales/get-orders-filter",
  placeOrder: "website-sales/place-order",
  products: "product/get-product-list-frontend",
  variants: "product/get-variance-by-product",
  orderItems: "website-sales/get-order-items",
  districts: "address/get-all-district",
} as const
export type PanelEndpointKey = keyof typeof PANEL_ENDPOINT_DEFAULTS
export const PANEL_ENDPOINT_KEYS = Object.keys(
  PANEL_ENDPOINT_DEFAULTS,
) as PanelEndpointKey[]
export type PanelEndpoints = Partial<Record<PanelEndpointKey, string>>

export const PANEL_ENDPOINT_MAX = 200
// A path under the main link only: no scheme, no host, no query, no "..".
const ENDPOINT_RE = /^[A-Za-z0-9_\-./]+$/
const LEADING_SLASHES_RE = /^\/+/
const TRAILING_SLASHES_RE = /\/+$/

/** A cleaned endpoint path, "" for none, or null when it is not a plain path. */
export function normalizePanelEndpoint(value: unknown): string | null {
  if (typeof value !== "string") {
    return ""
  }
  const path = value.trim().replace(LEADING_SLASHES_RE, "")
  if (!path) {
    return ""
  }
  return path.length <= PANEL_ENDPOINT_MAX &&
    ENDPOINT_RE.test(path) &&
    !path.split("/").includes("..")
    ? path
    : null
}

/** The full link of one panel call. */
export function panelEndpointUrl(
  settings: { baseUrl: string; endpoints?: PanelEndpoints },
  key: PanelEndpointKey,
): URL {
  const base = `${settings.baseUrl.replace(TRAILING_SLASHES_RE, "")}/`
  return new URL(
    settings.endpoints?.[key] ?? PANEL_ENDPOINT_DEFAULTS[key],
    base,
  )
}

/**
 * The panel's address, taken from an older saved "get orders" link: everything
 * before `/website-sales/`, or the link's origin when it has no such part.
 */
export function panelBaseUrl(apiUrl: string): string {
  const url = new URL(apiUrl)
  const at = url.pathname.indexOf("/website-sales/")
  return `${url.origin}${at >= 0 ? url.pathname.slice(0, at) : ""}/`
}

const dhakaDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Dhaka",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
})

/** The JSON the panel's `place-order` endpoint expects. */
export function buildPlaceOrderBody(input: {
  customer: PlaceOrderCustomer
  charges: PlaceOrderCharges
  lines: readonly ResolvedOrderLine[]
  now: number
}): Raw {
  // The panel keeps its dates in Bangladesh time.
  const created_date = dhakaDay.format(new Date(input.now))
  const time_in_milliseconds = input.now
  const note = input.charges.note.trim()
  return {
    customer_name: input.customer.name.trim(),
    customer_phone: input.customer.phone,
    customer_address: input.customer.address.trim(),
    division_id: input.customer.divisionId,
    district_id: input.customer.districtId,
    delivery_charge: input.charges.deliveryCharge,
    payment_method: "cod",
    // Same as an order typed into the panel by its own staff: waiting to be
    // confirmed, already verified, not a storefront order (no OTP, no call).
    pending: 1,
    is_website: 0,
    is_unverified: 0,
    order_source: input.charges.source,
    collected_amount: input.charges.advance,
    invoice_discount: input.charges.discount,
    ...(note ? { order_notes: note } : {}),
    ...(input.charges.adminUserId
      ? { admin_user_id: input.charges.adminUserId }
      : {}),
    // Always spelled out, so the customer is texted only when the workspace
    // chose it, whatever the panel's default is.
    send_sms: input.charges.sendSms === true,
    ...(input.charges.sendSms === true && input.charges.alphaSms === true
      ? { is_alpha_sms: true }
      : {}),
    created_date,
    date_in_text: created_date,
    time_in_milliseconds,
    orderitems: input.lines.map((line) => ({
      product_id: line.productId,
      variance_id: line.hasVariants ? line.varianceId : 0,
      has_variance: line.hasVariants ? 1 : 0,
      selling_price: line.listPrice,
      offer_price: line.offerPrice,
      sale_price: line.unitPrice,
      quantity: line.quantity,
      spec_name: line.specName,
      created_date,
      date_in_text: created_date,
      time_in_milliseconds,
    })),
  }
}

/** The new order's number from the panel's answer, or null when it has none. */
export function parsePlacedOrderId(body: unknown): number | null {
  return id((body as Raw | null)?.insertId)
}

/** Currency of every panel order, as Meta expects it on a Purchase event. */
export const PANEL_ORDER_CURRENCY = "BDT"

/**
 * What the customer bought, as the plain decimal Meta takes for a Purchase:
 * the products after discount, without the delivery charge. `null` when
 * nothing is left to report.
 */
export function orderPurchaseValue(input: {
  productsTotal: number
  discount: number
}): string | null {
  const value =
    Math.round((input.productsTotal - Math.max(0, input.discount)) * 100) / 100
  return Number.isFinite(value) && value > 0 ? String(value) : null
}
