/**
 * Bangladeshi mobile numbers: 01[3-9] + 8 digits (11 digits), optionally
 * written with +88 / 88 / 880 / 0088 in front, Bangla digits, spaces or dashes.
 */

const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯"
const BANGLA_DIGIT_RE = /[০-৯]/g
const NON_DIGIT_RE = /\D/g
const BD_MOBILE = /^01[3-9]\d{8}$/
const TEN_DIGIT_MOBILE = /^1[3-9]/

export function toAsciiDigits(text: string): string {
  return text.replace(BANGLA_DIGIT_RE, (digit) =>
    String(BANGLA_DIGITS.indexOf(digit)),
  )
}

function stripCountryCode(digits: string): string {
  // 88 01…, 880 1…, 880 01… (the 0 written twice)
  const rest = digits.slice(2)
  if (rest.startsWith("00") && BD_MOBILE.test(rest.slice(1))) {
    return rest.slice(1)
  }
  if (BD_MOBILE.test(rest)) {
    return rest
  }
  const withLeadingZero = `0${rest.slice(1)}`
  return BD_MOBILE.test(withLeadingZero) ? withLeadingZero : digits
}

/**
 * "+8801608592840", "8801608592840", "+88001608592840", "01608-592840"
 * → "01608592840". Null when not a BD mobile.
 */
export function normalizeBdPhone(
  raw: string | null | undefined,
): string | null {
  if (!raw) {
    return null
  }
  let digits = toAsciiDigits(raw).replace(NON_DIGIT_RE, "")
  if (digits.startsWith("00")) {
    digits = digits.slice(2)
  }
  if (digits.startsWith("88") && digits.length >= 12) {
    digits = stripCountryCode(digits)
  } else if (digits.length === 10 && TEN_DIGIT_MOBILE.test(digits)) {
    digits = `0${digits}`
  }
  return BD_MOBILE.test(digits) ? digits : null
}

// Optional country prefix (+88, 0088, +880, +8800…), then 0 1 [3-9] and 8
// digits with at most one space or dash between digits, nothing glued to
// either side.
const PHONE_IN_TEXT =
  /(?<![\d+])(?:\+?(?:00)?88[\s-]?0?[\s-]?)?(0[\s-]?1[\s-]?[3-9](?:[\s-]?\d){8})(?!\d)/g

/** Every BD mobile number written in `text`, in order, without repeats. */
export function extractBdPhones(text: string | null | undefined): string[] {
  if (!text) {
    return []
  }
  const found: string[] = []
  for (const match of toAsciiDigits(text).matchAll(PHONE_IN_TEXT)) {
    const phone = normalizeBdPhone(match[1])
    if (phone && !found.includes(phone)) {
      found.push(phone)
    }
  }
  return found
}

/** At most this many numbers are shown and looked up per chat. */
export const MAX_CHAT_PHONES = 5

/**
 * The numbers that belong to one order, most likely first: the ones written
 * on the confirmation itself, then the contact's own number, then any other
 * number written in the chat (pass those customer messages first).
 */
export function collectOrderPhones(input: {
  slipText: string
  contactPhone?: string | null
  chatTexts?: readonly string[]
}): string[] {
  const phones: string[] = []
  const add = (phone: string | null) => {
    if (phone && !phones.includes(phone) && phones.length < MAX_CHAT_PHONES) {
      phones.push(phone)
    }
  }
  for (const phone of extractBdPhones(input.slipText)) {
    add(phone)
  }
  add(normalizeBdPhone(input.contactPhone))
  for (const text of input.chatTexts ?? []) {
    if (phones.length >= MAX_CHAT_PHONES) {
      break
    }
    for (const phone of extractBdPhones(text)) {
      add(phone)
    }
  }
  return phones
}
