/**
 * Order detection for the admin order report. An "order" is the confirmation
 * slip an agent sends in chat (item, customer name, address, phone, price) —
 * never anything the customer writes.
 *
 * The SQL pre-filter in `@chatbotx.io/database`
 * (`repositories/agent-report/repository.ts`, `orderSlipCandidate`) must
 * stay a superset of `looksLikeOrderSlip`: change one, change the other.
 */

const BENGALI_ZERO = "০".charCodeAt(0)
const BENGALI_DIGIT = /[০-৯]/g

const MIN_ORDER_AMOUNT = 50
const MAX_ORDER_AMOUNT = 500_000

// Explicit slip markers: "অডার=", "Order-", "মোট=", "Total=".
const SLIP_MARKERS = [/অডার\s*=/i, /\border\s*-/i, /মোট\s*=/i, /\btotal\s*=/i]
// A slip that opens with the word "order" ("Order~ 10 pis ...").
const STARTS_WITH_ORDER = /^\s*(?:order|অডার|অর্ডার)/i
// A Bangladeshi mobile number, with optional spaces or dashes inside.
const PHONE = /(?<!\d)(?:\+?88)?01[3-9](?:[\s-]?\d){8}(?!\d)/g

const LABELLED_TOTAL = /(?:মোট|total)\s*=\s*([\d,]+)/gi
const SUM_WITH_TOTAL = /\d[\d,]*(?:\s*\+\s*\d[\d,]*)+\s*=\s*(\d[\d,]*)/g
const BARE_SUM = /\d[\d,]*(?:\s*\+\s*\d[\d,]*)+/g
const PRODUCT_AND_CHARGE =
  /(\d[\d,]*)\s*৳[^\d]*(?:ডেলিভারি\s*)?চার্জ\s*=\s*(\d[\d,]*)/i
const PAYABLE = /\bpp\s*[:=-]?\s*(\d[\d,]*)/gi
const CURRENCY_AMOUNT = /(\d[\d,]*)\s*(?:৳|টাকা|tk\b|taka\b|bdt\b)/gi

export function toEnglishDigits(text: string): string {
  return text.replace(BENGALI_DIGIT, (digit) =>
    String(digit.charCodeAt(0) - BENGALI_ZERO),
  )
}

const toAmount = (raw: string): number => Number(raw.replace(/,/g, ""))

const isOrderAmount = (amount: number): boolean =>
  Number.isFinite(amount) &&
  amount >= MIN_ORDER_AMOUNT &&
  amount <= MAX_ORDER_AMOUNT

function lastMatch(text: string, pattern: RegExp): RegExpMatchArray | null {
  let last: RegExpMatchArray | null = null
  for (const match of text.matchAll(pattern)) {
    last = match
  }
  return last
}

/**
 * The order total written on a slip, or null when none can be read. Tried in
 * order, first hit wins:
 *   1. "মোট=1190" / "Total=1190" (the last one in the message)
 *   2. "1100+90=1190" → the number after "="
 *   3. "1100+90" → the parts added up
 *   4. "1100৳ চার্জ=90৳" → product plus charge
 *   5. "Pp: 965"
 *   6. the largest "965 টাকা" / "965৳" / "965 tk"
 * Amounts below 50 or above 500,000 are ignored.
 */
export function parseOrderTotalFromText(text: string): number | null {
  // Phone numbers go first so their digits are never read as money.
  const source = toEnglishDigits(text).replace(PHONE, " ")

  const labelled = lastMatch(source, LABELLED_TOTAL)
  if (labelled?.[1] && isOrderAmount(toAmount(labelled[1]))) {
    return toAmount(labelled[1])
  }

  const summed = lastMatch(source, SUM_WITH_TOTAL)
  if (summed?.[1] && isOrderAmount(toAmount(summed[1]))) {
    return toAmount(summed[1])
  }

  const bareSum = lastMatch(source, BARE_SUM)
  if (bareSum) {
    const total = bareSum[0]
      .split("+")
      .reduce((sum, part) => sum + toAmount(part.trim()), 0)
    if (isOrderAmount(total)) {
      return total
    }
  }

  const charged = source.match(PRODUCT_AND_CHARGE)
  if (charged?.[1] && charged[2]) {
    const total = toAmount(charged[1]) + toAmount(charged[2])
    if (isOrderAmount(total)) {
      return total
    }
  }

  const payable = lastMatch(source, PAYABLE)
  if (payable?.[1] && isOrderAmount(toAmount(payable[1]))) {
    return toAmount(payable[1])
  }

  let largest: number | null = null
  for (const match of source.matchAll(CURRENCY_AMOUNT)) {
    const amount = toAmount(match[1] ?? "")
    if (isOrderAmount(amount) && (largest === null || amount > largest)) {
      largest = amount
    }
  }
  return largest
}

/**
 * Whether an agent message is an order slip: it carries an explicit marker,
 * or it has a price together with either the customer's phone number or an
 * opening "Order". A bare price quote ("999+130=1129") is not an order.
 */
export function looksLikeOrderSlip(text: string): boolean {
  const source = toEnglishDigits(text)
  if (SLIP_MARKERS.some((marker) => marker.test(source))) {
    return true
  }

  const hasPhone = source.search(PHONE) !== -1
  if (!(hasPhone || STARTS_WITH_ORDER.test(source))) {
    return false
  }
  return parseOrderTotalFromText(source) !== null
}
