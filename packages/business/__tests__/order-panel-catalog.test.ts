import { describe, expect, it } from "vitest"
import {
  buildPlaceOrderBody,
  cutPrice,
  defaultUnitPrice,
  normalizePanelEndpoint,
  panelBaseUrl,
  panelEndpointUrl,
  panelProductImageUrl,
  parsePanelDistricts,
  parsePanelOrderItems,
  parsePanelProducts,
  parsePanelVariants,
  parsePlacedOrderId,
  searchPanelProducts,
} from "../src/order-panel/catalog"
import { normalizeOrderPanelSettings } from "../src/order-panel/service"

describe("panelBaseUrl", () => {
  it.each([
    [
      "https://api.shop.test/website-sales/get-orders-filter",
      "https://api.shop.test/",
    ],
    [
      "https://shop.test/api/v1/website-sales/get-orders-filter?x=1",
      "https://shop.test/api/v1/",
    ],
    ["https://api.shop.test/orders", "https://api.shop.test/"],
  ])("%s → %s", (link, base) => {
    expect(panelBaseUrl(link)).toBe(base)
    expect(new URL("product/get-single-product", base).toString()).toBe(
      `${base}product/get-single-product`,
    )
  })
})

describe("catalog parsers", () => {
  const products = parsePanelProducts([
    {
      product_id: 101,
      product_code: 1042,
      product_name_en: "Girls Winter Combo",
      selling_price: 1290,
      offerPrice: 990,
      has_variance: 1,
      is_stock_out: 0,
    },
    { product_id: 108, product_name_en: "Baby Socks", selling_price: 650 },
    { product_id: 0, product_name_en: "No id" },
    { product_id: 5 },
    "junk",
  ])

  it("keeps well-formed products only", () => {
    expect(products.map((product) => product.productId)).toEqual([101, 108])
    expect(products[0]).toMatchObject({
      code: "1042",
      hasVariants: true,
      offerPrice: 990,
    })
    expect(products[1]).toMatchObject({ hasVariants: false, offerPrice: 0 })
  })

  it("charges the offer price when there is one", () => {
    expect(defaultUnitPrice(products[0])).toBe(990)
    expect(defaultUnitPrice(products[1])).toBe(650)
  })

  it("searches by every word, in the name or the code", () => {
    const find = (search: string) =>
      searchPanelProducts(products, search, 10).map((p) => p.productId)
    expect(find("")).toEqual([101, 108])
    expect(find("combo girls")).toEqual([101])
    expect(find("1042")).toEqual([101])
    expect(find("shoes")).toEqual([])
    expect(searchPanelProducts(products, "", 1)).toHaveLength(1)
  })

  it("searches by category and builds the picture link", () => {
    const [shirt, plain] = parsePanelProducts(
      [
        {
          product_id: 7,
          product_name_en: "Boys Combo",
          category_name: "Winter Boys",
          slug: "boys-winter-combo-red",
          product_image_name: "177_red shirt%20a.webp",
          selling_price: 1200,
          offerPrice: 850,
        },
        { product_id: 8, product_name_en: "Plain Cap", selling_price: 300 },
      ],
      "https://api.shop.test/",
    )
    expect(shirt.imageUrl).toBe(
      "https://api.shop.test/productimages/177_red%20shirt%2520a.webp",
    )
    expect(plain).toMatchObject({ category: null, imageUrl: null })
    expect(
      searchPanelProducts([shirt, plain], "winter", 10).map((p) => p.productId),
    ).toEqual([7])
    expect(
      panelProductImageUrl("https://api.shop.test", "../a.webp"),
    ).toBeNull()
    const bySlug = (search: string) =>
      searchPanelProducts([shirt, plain], search, 10).map((p) => p.productId)
    expect(bySlug("boys-winter-combo-red")).toEqual([7])
    expect(bySlug("Combo-Red")).toEqual([7])
    expect(bySlug("combo red")).toEqual([7])
    expect(panelProductImageUrl(null, "a.webp")).toBeNull()
  })

  it("shows the list price cut only above a real offer price", () => {
    expect(cutPrice({ price: 1200, offerPrice: 850 })).toBe(1200)
    expect(cutPrice({ price: 1200, offerPrice: 0 })).toBeNull()
    expect(cutPrice({ price: 1200, offerPrice: 1200 })).toBeNull()
  })

  it("reads variants, districts and order items", () => {
    expect(
      parsePanelVariants({
        data: [
          {
            variance_id: 55,
            variance_name: "Pink",
            price: 1290,
            offer_price: 990,
          },
          { variance_id: null },
        ],
      }),
    ).toEqual([{ varianceId: 55, name: "Pink", price: 1290, offerPrice: 990 }])

    expect(
      parsePanelDistricts([
        { district_id: 2, division_id: 1, district_name: "Gazipur" },
        { district_id: 1, division_id: 1, district_name: "Dhaka" },
        { district_id: 3, district_name: "No division" },
      ]).map((district) => district.name),
    ).toEqual(["Dhaka", "Gazipur"])

    expect(
      parsePanelOrderItems([
        {
          sales_items_id: 9,
          product_name_en: "Socks",
          spec_name: "M",
          quantity: 2,
          sale_price: 650,
        },
      ]),
    ).toEqual([
      { id: "9", name: "Socks", variant: "M", quantity: 2, salePrice: 650 },
    ])
  })
})

describe("buildPlaceOrderBody", () => {
  const body = buildPlaceOrderBody({
    customer: {
      name: " Rahim ",
      phone: "01712345678",
      address: "Dhanmondi",
      districtId: 1,
      divisionId: 3,
    },
    charges: {
      deliveryCharge: 70,
      discount: 50,
      advance: 0,
      note: "  ",
      source: "messenger",
    },
    lines: [
      {
        productId: 101,
        varianceId: 55,
        quantity: 2,
        unitPrice: 900,
        hasVariants: true,
        listPrice: 1290,
        offerPrice: 990,
        specName: "Pink",
      },
      {
        productId: 108,
        varianceId: 77,
        quantity: 1,
        unitPrice: 650,
        hasVariants: false,
        listPrice: 650,
        offerPrice: 0,
        specName: null,
      },
    ],
    // 2026-12-27 19:30 UTC is already the 28th in Bangladesh.
    now: Date.parse("2026-12-27T19:30:00Z"),
  })

  it("fills the order header", () => {
    expect(body).toMatchObject({
      customer_name: "Rahim",
      customer_phone: "01712345678",
      division_id: 3,
      district_id: 1,
      delivery_charge: 70,
      invoice_discount: 50,
      payment_method: "cod",
      order_source: "messenger",
      created_date: "2026-12-28",
    })
    expect(body).not.toHaveProperty("order_notes")
    // Never texts the customer unless the workspace turned it on.
    expect(body).toMatchObject({ send_sms: false })
    expect(body).not.toHaveProperty("admin_user_id")
    expect(body).not.toHaveProperty("is_alpha_sms")
  })

  it("maps each line, dropping the variant of a simple product", () => {
    const [first, second] = body.orderitems as Record<string, unknown>[]
    expect(first).toMatchObject({
      product_id: 101,
      variance_id: 55,
      has_variance: 1,
      selling_price: 1290,
      offer_price: 990,
      sale_price: 900,
      quantity: 2,
      spec_name: "Pink",
    })
    expect(second).toMatchObject({ variance_id: 0, has_variance: 0 })
  })
})

describe("buildPlaceOrderBody options", () => {
  const build = (charges: object) =>
    buildPlaceOrderBody({
      customer: {
        name: "A",
        phone: "01712345678",
        address: "B",
        districtId: 1,
        divisionId: 1,
      },
      charges: {
        deliveryCharge: 0,
        discount: 0,
        advance: 0,
        note: "",
        source: "messenger",
        ...charges,
      },
      lines: [],
      now: 0,
    })

  it("sends the panel user and the SMS choices", () => {
    expect(
      build({ adminUserId: 7, sendSms: true, alphaSms: true }),
    ).toMatchObject({ admin_user_id: 7, send_sms: true, is_alpha_sms: true })
  })

  it("ignores Alpha SMS while SMS is off", () => {
    const body = build({ alphaSms: true })
    expect(body).toMatchObject({ send_sms: false })
    expect(body).not.toHaveProperty("is_alpha_sms")
  })
})

describe("parsePlacedOrderId", () => {
  it("reads insertId and nothing else", () => {
    expect(parsePlacedOrderId({ insertId: 48_213, affectedRows: 1 })).toBe(
      48_213,
    )
    expect(parsePlacedOrderId({ insertId: 0 })).toBeNull()
    expect(parsePlacedOrderId({ message: "blocked" })).toBeNull()
    expect(parsePlacedOrderId(null)).toBeNull()
  })
})

describe("panel endpoints", () => {
  it("builds each call under the main link", () => {
    const settings = { baseUrl: "https://api.shop.test/v1/" }
    expect(panelEndpointUrl(settings, "placeOrder").toString()).toBe(
      "https://api.shop.test/v1/website-sales/place-order",
    )
    expect(
      panelEndpointUrl(
        { ...settings, endpoints: { products: "catalog/list" } },
        "products",
      ).toString(),
    ).toBe("https://api.shop.test/v1/catalog/list")
  })

  it("accepts plain paths only", () => {
    expect(normalizePanelEndpoint(" /orders/check ")).toBe("orders/check")
    expect(normalizePanelEndpoint("")).toBe("")
    expect(normalizePanelEndpoint(undefined)).toBe("")
    // Leading slashes are dropped, so this stays a path under the main link.
    expect(normalizePanelEndpoint("//evil.test/x")).toBe("evil.test/x")
    for (const bad of ["https://evil.test/x", "a/../b", "orders?x=1", "a b"]) {
      expect(normalizePanelEndpoint(bad)).toBeNull()
    }
  })
})

describe("normalizeOrderPanelSettings", () => {
  it("keeps the main link and only the endpoints that differ", () => {
    expect(
      normalizeOrderPanelSettings({
        baseUrl: "https://api.shop.test/",
        dbName: "db_shop",
        endpoints: {
          placeOrder: "website-sales/place-order",
          products: "/catalog/list",
          districts: "",
        },
      }),
    ).toEqual({
      baseUrl: "https://api.shop.test",
      dbName: "db_shop",
      endpoints: { products: "catalog/list" },
    })
  })

  it("reads settings saved as one full get-orders link", () => {
    expect(
      normalizeOrderPanelSettings({
        apiUrl: "https://api.shop.test/website-sales/get-orders-filter",
        dbName: "db_shop",
      }),
    ).toEqual({ baseUrl: "https://api.shop.test", dbName: "db_shop" })
    expect(
      normalizeOrderPanelSettings({
        apiUrl: "https://api.shop.test/custom/orders",
        dbName: "db_shop",
      }),
    ).toEqual({
      baseUrl: "https://api.shop.test",
      dbName: "db_shop",
      endpoints: { checkOrders: "custom/orders" },
    })
  })

  it("refuses a bad link, database name or endpoint", () => {
    const ok = { baseUrl: "https://api.shop.test", dbName: "db_shop" }
    expect(
      normalizeOrderPanelSettings({ ...ok, baseUrl: "ftp://x" }),
    ).toBeNull()
    expect(normalizeOrderPanelSettings({ ...ok, dbName: "db shop" })).toBeNull()
    expect(
      normalizeOrderPanelSettings({
        ...ok,
        endpoints: { products: "https://evil.test" },
      }),
    ).toBeNull()
  })
})
