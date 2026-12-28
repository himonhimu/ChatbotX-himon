"use client"

import type {
  PanelOrder,
  PanelOrderItem,
  PanelProduct,
  PanelVariant,
  PlacedPanelOrder,
} from "@chatbotx.io/business"
import {
  cutPrice,
  defaultUnitPrice,
  PLACE_ORDER_SOURCES,
  type PlaceOrderSource,
} from "@chatbotx.io/business/order-panel-catalog"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chatbotx.io/ui/components/ui/dialog"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chatbotx.io/ui/components/ui/select"
import { Textarea } from "@chatbotx.io/ui/components/ui/textarea"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@chatbotx.io/ui/components/ui/tooltip"
import {
  CheckCircle2Icon,
  ImageIcon,
  Loader2Icon,
  ShoppingCartIcon,
  Trash2Icon,
} from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useEffect, useId, useState } from "react"
import { toast } from "sonner"
import {
  loadCustomerOrdersAction,
  loadOrderFormAction,
  loadPanelOrderItemsAction,
  loadPanelVariantsAction,
  loadPlacedOrdersAction,
  placePanelOrderAction,
  searchPanelProductsAction,
} from "../actions/place-order.actions"
import type { OrderFormData } from "../schema"

type PlaceOrderButtonProps = {
  workspaceId: string
  conversationId: string
  contactName?: string | null
  channel?: string | null
  // Called once the order made this chat a converted lead.
  onConverted?: () => void
}

type Line = {
  key: string
  productId: number
  varianceId: number
  name: string
  variant: string | null
  quantity: string
  unitPrice: string
}

const SEARCH_DELAY_MS = 300
const PHONE_RE = /^01\d{9}$/
const NON_DIGIT_RE = /\D/g
const NON_AMOUNT_RE = /[^\d.]/g

const amount = (value: string): number => {
  const parsed = Number(value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0
}

const sourceFor = (channel?: string | null): PlaceOrderSource =>
  PLACE_ORDER_SOURCES.find((source) => source === channel) ?? "messenger"

/** The chat header's "Place order" button and its form. */
export function PlaceOrderButton(props: PlaceOrderButtonProps) {
  const t = useTranslations("orderPanel.place")
  const [open, setOpen] = useState(false)
  const [placed, setPlaced] = useState<PlacedPanelOrder[]>([])
  const [reload, setReload] = useState(0)
  const { workspaceId, conversationId } = props

  // The order numbers already placed from this chat, shown on the button.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `reload` re-reads after an order is placed
  useEffect(() => {
    let cancelled = false
    setPlaced([])
    loadPlacedOrdersAction(workspaceId, { conversationId })
      .then((result) => !cancelled && setPlaced(result?.data ?? []))
      .catch(() => undefined)
    return () => {
      cancelled = true
    }
  }, [workspaceId, conversationId, reload])

  const label =
    placed.length > 0
      ? t("placedOrders", {
          ids: placed.map((order) => `#${order.orderId}`).join(", "),
        })
      : t("button")

  return (
    <>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              aria-label={label}
              className="shrink-0 gap-1"
              onClick={() => setOpen(true)}
              size={placed.length > 0 ? "sm" : "icon"}
              variant={placed.length > 0 ? "secondary" : "ghost"}
            >
              <ShoppingCartIcon />
              {placed.length > 0 && (
                <span className="tabular-nums">
                  #{placed[0].orderId}
                  {placed.length > 1 && ` +${placed.length - 1}`}
                </span>
              )}
            </Button>
          }
        />
        <TooltipContent>
          <p>{label}</p>
        </TooltipContent>
      </Tooltip>

      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="flex max-h-[92vh] flex-col gap-4 overflow-hidden sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("title")}</DialogTitle>
            <DialogDescription>{t("description")}</DialogDescription>
          </DialogHeader>
          {/* Mounted per opening, so every order starts from an empty form. */}
          {open && (
            <PlaceOrderForm
              key={props.conversationId}
              {...props}
              onClose={() => setOpen(false)}
              onPlaced={() => setReload((value) => value + 1)}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

function PlaceOrderForm({
  workspaceId,
  conversationId,
  contactName,
  channel,
  onClose,
  onPlaced,
  onConverted,
}: PlaceOrderButtonProps & { onClose: () => void; onPlaced: () => void }) {
  const t = useTranslations("orderPanel.place")
  const tActions = useTranslations("actions")
  const format = useFormatter()
  const ids = useId()

  const [form, setForm] = useState<OrderFormData | "failed" | null>(null)
  const [name, setName] = useState(contactName?.trim() ?? "")
  const [phone, setPhone] = useState("")
  const [address, setAddress] = useState("")
  const [districtId, setDistrictId] = useState("")
  const [source, setSource] = useState<PlaceOrderSource>(sourceFor(channel))
  const [delivery, setDelivery] = useState("")
  const [discount, setDiscount] = useState("")
  const [advance, setAdvance] = useState("")
  const [note, setNote] = useState("")
  const [lines, setLines] = useState<Line[]>([])

  const [search, setSearch] = useState("")
  const [results, setResults] = useState<PanelProduct[] | null>(null)
  const [picking, setPicking] = useState<{
    product: PanelProduct
    variants: PanelVariant[] | null
  } | null>(null)
  // The product picture shown large, while one is open.
  const [zoomed, setZoomed] = useState<{ name: string; url: string } | null>(
    null,
  )

  const [previous, setPrevious] = useState<PanelOrder[] | null>(null)
  const [items, setItems] = useState<Record<number, PanelOrderItem[]>>({})

  const [placing, setPlacing] = useState(false)
  const [prefilled, setPrefilled] = useState(false)
  const [placedId, setPlacedId] = useState<number | null>(null)
  const [facebook, setFacebook] = useState<
    "queued" | "skipped" | "failed" | null
  >(null)

  const money = (value: number) =>
    format.number(value, { maximumFractionDigits: 2 })

  useEffect(() => {
    let cancelled = false
    loadOrderFormAction(workspaceId, { conversationId })
      .then((result) => {
        if (cancelled) {
          return
        }
        const data = result?.data
        setForm(data ?? "failed")
        if (data?.phones[0]) {
          setPhone((current) => current || data.phones[0])
        }
        // Start from what the chat says; anything already typed is kept.
        const found = data?.suggestion
        if (found) {
          setAddress((current) => current || found.address)
          setDistrictId(
            (current) =>
              current || (found.districtId ? String(found.districtId) : ""),
          )
          setDelivery(
            (current) =>
              current ||
              (found.deliveryCharge ? String(found.deliveryCharge) : ""),
          )
          if (found.name) {
            setName(found.name)
          }
          setPrefilled(true)
        }
      })
      .catch(() => !cancelled && setForm("failed"))
    return () => {
      cancelled = true
    }
  }, [workspaceId, conversationId])

  const configured = form !== null && form !== "failed" && form.configured

  // Product search, a moment after typing stops. Empty shows the first ones.
  useEffect(() => {
    if (!configured) {
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      searchPanelProductsAction(workspaceId, { search })
        .then((result) => !cancelled && setResults(result?.data ?? []))
        .catch(() => !cancelled && setResults([]))
    }, SEARCH_DELAY_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [configured, workspaceId, search])

  // The customer's earlier orders, so a repeat order is noticed before placing.
  useEffect(() => {
    setPrevious(null)
    if (!(configured && PHONE_RE.test(phone))) {
      return
    }
    let cancelled = false
    const timer = setTimeout(() => {
      loadCustomerOrdersAction(workspaceId, { phone })
        .then((result) => !cancelled && setPrevious(result?.data ?? []))
        .catch(() => !cancelled && setPrevious([]))
    }, SEARCH_DELAY_MS)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [configured, workspaceId, phone])

  const addLine = (product: PanelProduct, variant?: PanelVariant) => {
    const varianceId = variant?.varianceId ?? 0
    const key = `${product.productId}:${varianceId}`
    setLines((current) => {
      const existing = current.find((line) => line.key === key)
      if (existing) {
        return current.map((line) =>
          line.key === key
            ? { ...line, quantity: String(amount(line.quantity) + 1) }
            : line,
        )
      }
      return [
        ...current,
        {
          key,
          productId: product.productId,
          varianceId,
          name: product.name,
          variant: variant?.name ?? null,
          quantity: "1",
          unitPrice: String(defaultUnitPrice(variant ?? product)),
        },
      ]
    })
    setPicking(null)
  }

  const pick = async (product: PanelProduct) => {
    if (!product.hasVariants) {
      addLine(product)
      return
    }
    setPicking({ product, variants: null })
    const result = await loadPanelVariantsAction(workspaceId, {
      productId: product.productId,
    }).catch(() => null)
    setPicking((current) =>
      current?.product.productId === product.productId
        ? { product, variants: result?.data ?? [] }
        : current,
    )
  }

  const updateLine = (key: string, patch: Partial<Line>) =>
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    )

  const toggleItems = async (orderId: number) => {
    if (items[orderId]) {
      setItems(({ [orderId]: _closed, ...rest }) => rest)
      return
    }
    const result = await loadPanelOrderItemsAction(workspaceId, {
      orderId,
    }).catch(() => null)
    setItems((current) => ({ ...current, [orderId]: result?.data ?? [] }))
  }

  const subtotal = lines.reduce(
    (sum, line) => sum + amount(line.quantity) * amount(line.unitPrice),
    0,
  )
  const payable =
    subtotal + amount(delivery) - amount(discount) - amount(advance)

  const ready =
    name.trim() !== "" &&
    PHONE_RE.test(phone) &&
    address.trim() !== "" &&
    districtId !== "" &&
    delivery.trim() !== "" &&
    lines.length > 0 &&
    lines.every((line) => Number.isInteger(amount(line.quantity))) &&
    lines.every((line) => amount(line.quantity) >= 1)

  const submit = async () => {
    if (!ready || placing) {
      return
    }
    setPlacing(true)
    try {
      const result = await placePanelOrderAction(workspaceId, {
        conversationId,
        name,
        phone,
        address,
        districtId: Number(districtId),
        deliveryCharge: amount(delivery),
        discount: amount(discount),
        advance: amount(advance),
        note,
        source,
        lines: lines.map((line) => ({
          productId: line.productId,
          varianceId: line.varianceId,
          quantity: amount(line.quantity),
          unitPrice: amount(line.unitPrice),
        })),
      })
      const data = result?.data
      if (data?.orderId) {
        setPlacedId(data.orderId)
        setFacebook(data.conversion?.facebook ?? null)
        if (data.conversion?.leadStage) {
          onConverted?.()
        }
        onPlaced()
      } else if (data?.error === "rejected") {
        toast.error(t("errors.rejected", { message: data.message ?? "" }))
      } else if (data?.error === "invalid" || result?.validationErrors) {
        toast.error(t("errors.invalid"))
      } else if (data?.error === "notConfigured") {
        toast.error(t("notConfigured"))
      } else {
        toast.error(t("errors.failed"))
      }
    } catch {
      toast.error(t("errors.failed"))
    } finally {
      setPlacing(false)
    }
  }

  if (form === null) {
    return (
      <div className="flex justify-center py-10">
        <Loader2Icon
          aria-hidden="true"
          className="size-5 animate-spin text-muted-foreground"
        />
      </div>
    )
  }
  if (form === "failed" || !form.configured) {
    return (
      <p className="py-6 text-muted-foreground text-sm">
        {form === "failed" ? t("loadFailed") : t("notConfigured")}
      </p>
    )
  }

  if (placedId) {
    return (
      <>
        <div className="flex flex-col items-center gap-2 py-6 text-center">
          <CheckCircle2Icon
            aria-hidden="true"
            className="size-10 text-emerald-500"
          />
          <p className="font-semibold text-lg">{t("placedTitle")}</p>
          <p className="text-muted-foreground text-sm">
            {t("placed", { id: placedId })}
          </p>
          <p className="text-muted-foreground text-xs">
            {t(facebook === "queued" ? "convertedFacebook" : "converted")}
          </p>
        </div>
        <DialogFooter className="gap-2 sm:space-x-0">
          <Button
            onClick={async () => {
              await navigator.clipboard.writeText(String(placedId))
              toast.success(t("copied"))
            }}
            type="button"
            variant="outline"
          >
            {t("copyNumber")}
          </Button>
          <Button onClick={onClose} type="button">
            {tActions("confirm")}
          </Button>
        </DialogFooter>
      </>
    )
  }

  return (
    <>
      <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-1">
        {form.placed.length > 0 && (
          <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm">
            <p className="pb-1 font-medium text-xs">{t("alreadyPlaced")}</p>
            <ul className="flex flex-col gap-0.5">
              {form.placed.map((order) => (
                <li className="tabular-nums" key={order.orderId}>
                  #{order.orderId} ·{" "}
                  {format.dateTime(new Date(order.at), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}{" "}
                  · {money(order.total)}
                </li>
              ))}
            </ul>
          </div>
        )}
        {prefilled && (
          <p className="rounded-lg bg-muted px-3 py-2 text-muted-foreground text-xs">
            {t("prefilled")}
          </p>
        )}
        {/* Customer */}
        <section className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${ids}-name`}>{t("name")}</Label>
            <Input
              id={`${ids}-name`}
              maxLength={120}
              onChange={(event) => setName(event.target.value)}
              value={name}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${ids}-phone`}>{t("phone")}</Label>
            <Input
              dir="ltr"
              id={`${ids}-phone`}
              inputMode="numeric"
              maxLength={11}
              onChange={(event) =>
                setPhone(event.target.value.replace(NON_DIGIT_RE, ""))
              }
              placeholder="01XXXXXXXXX"
              value={phone}
            />
            {form.phones.length > 1 && (
              <div className="flex flex-wrap gap-1">
                {form.phones.map((found) => (
                  <Button
                    className="h-6 px-2 text-xs"
                    key={found}
                    onClick={() => setPhone(found)}
                    size="sm"
                    type="button"
                    variant={found === phone ? "secondary" : "outline"}
                  >
                    {found}
                  </Button>
                ))}
              </div>
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${ids}-district`}>{t("district")}</Label>
            <Select
              items={form.districts.map((district) => ({
                value: String(district.districtId),
                label: district.name,
              }))}
              onValueChange={(value) => setDistrictId(String(value ?? ""))}
              value={districtId}
            >
              <SelectTrigger className="w-full" id={`${ids}-district`}>
                <SelectValue placeholder={t("selectDistrict")} />
              </SelectTrigger>
              <SelectContent className="max-h-72">
                {form.districts.map((district) => (
                  <SelectItem
                    key={district.districtId}
                    value={String(district.districtId)}
                  >
                    {district.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${ids}-source`}>{t("source")}</Label>
            <Select
              items={PLACE_ORDER_SOURCES.map((option) => ({
                value: option,
                label: t(`sources.${option}`),
              }))}
              onValueChange={(value) => setSource(value as PlaceOrderSource)}
              value={source}
            >
              <SelectTrigger className="w-full" id={`${ids}-source`}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PLACE_ORDER_SOURCES.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`sources.${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label htmlFor={`${ids}-address`}>{t("address")}</Label>
            <Textarea
              id={`${ids}-address`}
              maxLength={500}
              onChange={(event) => setAddress(event.target.value)}
              rows={2}
              value={address}
            />
          </div>
        </section>

        {/* Earlier orders of this number */}
        {previous && (
          <section className="rounded-lg border p-3 text-sm">
            <p className="mb-2 font-medium">{t("previous")}</p>
            {previous.length === 0 ? (
              <p className="text-muted-foreground">{t("noPrevious")}</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {previous.map((order) => (
                  <li key={order.orderId}>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium tabular-nums">
                        #{order.orderId}
                      </span>
                      {order.createdAt && (
                        <span className="text-muted-foreground">
                          {format.dateTime(new Date(order.createdAt), {
                            dateStyle: "medium",
                          })}
                        </span>
                      )}
                      <span className="tabular-nums">
                        {money(order.totalAmount)}
                      </span>
                      <Badge variant="secondary">{order.status}</Badge>
                      <Button
                        className="h-6 px-2 text-xs"
                        onClick={() => toggleItems(order.orderId)}
                        size="sm"
                        type="button"
                        variant="ghost"
                      >
                        {t("viewItems")}
                      </Button>
                    </div>
                    {items[order.orderId] && (
                      <ul className="mt-1 ps-4 text-muted-foreground text-xs">
                        {items[order.orderId].map((item) => (
                          <li key={item.id}>
                            {item.quantity} × {item.name}
                            {item.variant ? ` (${item.variant})` : ""} ·{" "}
                            {money(item.salePrice)}
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* Products */}
        <section className="flex flex-col gap-2">
          <Label htmlFor={`${ids}-search`}>{t("products")}</Label>
          {form.suggestion && form.suggestion.request.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-sm">
              <p className="pb-1 font-medium text-xs">{t("requested")}</p>
              <ul className="flex flex-col gap-0.5">
                {form.suggestion.request.map((line) => (
                  <li className="break-words" key={line}>
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <Input
            id={`${ids}-search`}
            maxLength={80}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t("searchPlaceholder")}
            value={search}
          />
          <div className="max-h-44 overflow-y-auto rounded-lg border">
            {results === null && (
              <div className="flex justify-center py-4">
                <Loader2Icon
                  aria-hidden="true"
                  className="size-4 animate-spin text-muted-foreground"
                />
              </div>
            )}
            {results?.length === 0 && (
              <p className="p-3 text-muted-foreground text-sm">
                {t("noProducts")}
              </p>
            )}
            {results?.map((product) => {
              const mrp = cutPrice(product)
              return (
                <div
                  className="flex items-center gap-2 border-b ps-2 text-sm last:border-b-0 hover:bg-muted"
                  key={product.productId}
                >
                  {product.imageUrl ? (
                    <button
                      aria-label={t("viewImage", { name: product.name })}
                      className="size-10 shrink-0 cursor-zoom-in overflow-hidden rounded-md border bg-muted"
                      onClick={() =>
                        setZoomed({
                          name: product.name,
                          url: product.imageUrl ?? "",
                        })
                      }
                      type="button"
                    >
                      {/* biome-ignore lint/performance/noImgElement: a picture served by the workspace's own order panel, not an optimizable static asset */}
                      <img
                        alt=""
                        className="size-full object-cover"
                        height={40}
                        loading="lazy"
                        src={product.imageUrl}
                        width={40}
                      />
                    </button>
                  ) : (
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-md border bg-muted text-muted-foreground">
                      <ImageIcon aria-hidden="true" className="size-4" />
                    </span>
                  )}
                  <button
                    className="flex min-w-0 flex-1 items-center justify-between gap-3 py-2 pe-3 text-start"
                    onClick={() => pick(product)}
                    type="button"
                  >
                    <span className="min-w-0 flex-1 truncate">
                      {product.name}
                    </span>
                    {product.stockOut && (
                      <Badge variant="outline">{t("stockOut")}</Badge>
                    )}
                    <span className="flex shrink-0 items-baseline gap-1.5 tabular-nums">
                      {mrp !== null && (
                        <s className="text-muted-foreground text-xs">
                          {money(mrp)}
                        </s>
                      )}
                      <span className="font-medium">
                        {money(defaultUnitPrice(product))}
                      </span>
                    </span>
                  </button>
                </div>
              )
            })}
          </div>

          {picking && (
            <div className="rounded-lg border border-dashed p-3 text-sm">
              <p className="mb-2 font-medium">
                {t("chooseVariant", { name: picking.product.name })}
              </p>
              {picking.variants === null && (
                <Loader2Icon
                  aria-hidden="true"
                  className="size-4 animate-spin text-muted-foreground"
                />
              )}
              {picking.variants?.length === 0 && (
                <p className="text-muted-foreground">{t("noVariants")}</p>
              )}
              <div className="flex flex-wrap gap-1.5">
                {picking.variants?.map((variant) => (
                  <Button
                    key={variant.varianceId}
                    onClick={() => addLine(picking.product, variant)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {variant.name} ·{" "}
                    {cutPrice(variant) !== null && (
                      <s className="text-muted-foreground text-xs">
                        {money(cutPrice(variant) ?? 0)}
                      </s>
                    )}
                    {money(defaultUnitPrice(variant))}
                  </Button>
                ))}
              </div>
            </div>
          )}

          {lines.length === 0 ? (
            <p className="text-muted-foreground text-sm">{t("emptyCart")}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {lines.map((line) => (
                <li
                  className="flex flex-wrap items-center gap-2 rounded-lg border p-2 text-sm"
                  key={line.key}
                >
                  <span className="min-w-40 flex-1">
                    {line.name}
                    {line.variant && (
                      <span className="ms-1 text-muted-foreground">
                        ({line.variant})
                      </span>
                    )}
                  </span>
                  <Input
                    aria-label={t("quantity")}
                    className="w-16"
                    inputMode="numeric"
                    maxLength={3}
                    onChange={(event) =>
                      updateLine(line.key, {
                        quantity: event.target.value.replace(NON_DIGIT_RE, ""),
                      })
                    }
                    title={t("quantity")}
                    value={line.quantity}
                  />
                  <span aria-hidden="true">×</span>
                  <Input
                    aria-label={t("unitPrice")}
                    className="w-24"
                    inputMode="decimal"
                    maxLength={9}
                    onChange={(event) =>
                      updateLine(line.key, {
                        unitPrice: event.target.value.replace(
                          NON_AMOUNT_RE,
                          "",
                        ),
                      })
                    }
                    title={t("unitPrice")}
                    value={line.unitPrice}
                  />
                  <span className="w-20 text-end font-medium tabular-nums">
                    {money(amount(line.quantity) * amount(line.unitPrice))}
                  </span>
                  <Button
                    aria-label={t("remove")}
                    onClick={() =>
                      setLines((current) =>
                        current.filter((other) => other.key !== line.key),
                      )
                    }
                    size="icon"
                    title={t("remove")}
                    type="button"
                    variant="ghost"
                  >
                    <Trash2Icon className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Charges */}
        <section className="grid gap-3 sm:grid-cols-3">
          {(
            [
              ["delivery", "deliveryCharge", delivery, setDelivery],
              ["discount", "discount", discount, setDiscount],
              ["advance", "advance", advance, setAdvance],
            ] as const
          ).map(([field, label, value, setValue]) => (
            <div className="flex flex-col gap-1.5" key={field}>
              <Label htmlFor={`${ids}-${field}`}>{t(label)}</Label>
              <Input
                id={`${ids}-${field}`}
                inputMode="decimal"
                maxLength={9}
                onChange={(event) =>
                  setValue(event.target.value.replace(NON_AMOUNT_RE, ""))
                }
                value={value}
              />
            </div>
          ))}
          <div className="flex flex-col gap-1.5 sm:col-span-3">
            <Label htmlFor={`${ids}-note`}>{t("note")}</Label>
            <Textarea
              id={`${ids}-note`}
              maxLength={500}
              onChange={(event) => setNote(event.target.value)}
              rows={2}
              value={note}
            />
          </div>
        </section>
      </div>

      <DialogFooter className="flex-wrap items-center gap-3 sm:justify-between sm:space-x-0">
        <p className="text-sm">
          <span className="text-muted-foreground">
            {t("subtotal")}: {money(subtotal)} ·{" "}
          </span>
          <span className="font-semibold">
            {t("payable")}: {money(payable)}
          </span>
        </p>
        <div className="flex gap-2">
          <Button onClick={onClose} type="button" variant="ghost">
            {tActions("cancel")}
          </Button>
          <Button disabled={!ready || placing} onClick={submit} type="button">
            {placing && (
              <Loader2Icon aria-hidden="true" className="size-4 animate-spin" />
            )}
            {placing ? t("placing") : t("submit")}
          </Button>
        </div>
      </DialogFooter>

      <Dialog
        onOpenChange={(next) => {
          if (!next) {
            setZoomed(null)
          }
        }}
        open={zoomed !== null}
      >
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle className="pe-6 text-base">{zoomed?.name}</DialogTitle>
          </DialogHeader>
          {zoomed && (
            // biome-ignore lint/performance/noImgElement: a picture served by the workspace's own order panel, not an optimizable static asset
            <img
              alt={zoomed.name}
              className="max-h-[75vh] w-full rounded-md object-contain"
              height={800}
              src={zoomed.url}
              width={800}
            />
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}
