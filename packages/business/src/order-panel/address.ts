// Reads a customer's name, address, district and delivery charge out of a chat
// message: either what the customer typed or the order slip an agent wrote.
// There is no fixed format, so this works by elimination: take the phone
// numbers, prices, product, age and other non-address lines away, pull the
// name out, and what is left is the address.

/** What could be read from one message. Empty strings / null when not found. */
export type OrderDetails = {
  name: string
  address: string
  // The district's English name as in `BD_DISTRICTS`, to match a panel district.
  district: string | null
  deliveryCharge: number | null
  // The lines about what was ordered: products, sizes, ages, the price.
  request: string[]
}

// Each district: its English spellings first, then how it is written in Bangla.
const BD_DISTRICTS: readonly (readonly string[])[] = [
  ["bagerhat", "বাগেরহাট"],
  ["bandarban", "বান্দরবান"],
  ["barguna", "বরগুনা"],
  ["barisal", "barishal", "বরিশাল"],
  ["bhola", "ভোলা"],
  ["bogra", "bogura", "বগুড়া", "বগুরা"],
  ["brahmanbaria", "b.baria", "ব্রাহ্মণবাড়িয়া", "ব্রাহ্মণবাড়ীয়া", "বি.বাড়িয়া"],
  ["chandpur", "চাঁদপুর", "চাদপুর", "চান্দপুর"],
  ["chapainawabganj", "chapai nawabganj", "চাঁপাইনবাবগঞ্জ", "চাপাইনবাবগঞ্জ"],
  [
    "chattogram",
    "chittagong",
    "chattagram",
    "chottogram",
    "ctg",
    "চট্টগ্রাম",
    "চট্রগ্রাম",
    "চিটাগাং",
  ],
  ["chuadanga", "চুয়াডাঙ্গা", "চুয়াডাংগা"],
  ["comilla", "cumilla", "কুমিল্লা"],
  ["cox's bazar", "coxs bazar", "cox bazar", "coxsbazar", "কক্সবাজার"],
  ["dhaka", "ঢাকা"],
  ["dinajpur", "দিনাজপুর"],
  ["faridpur", "ফরিদপুর"],
  ["feni", "ফেনী", "ফেনি"],
  ["gaibandha", "গাইবান্ধা"],
  ["gazipur", "গাজীপুর", "গাজিপুর"],
  ["gopalganj", "gopalgonj", "গোপালগঞ্জ"],
  ["habiganj", "hobiganj", "হবিগঞ্জ"],
  ["jamalpur", "জামালপুর"],
  ["jessore", "jashore", "যশোর", "যশোহর"],
  ["jhalokati", "jhalakathi", "ঝালকাঠি", "ঝালকাঠী"],
  ["jhenaidah", "jhenidah", "ঝিনাইদহ"],
  ["joypurhat", "জয়পুরহাট"],
  ["khagrachhari", "khagrachari", "খাগড়াছড়ি"],
  ["khulna", "খুলনা"],
  ["kishoreganj", "kishorgonj", "kishoregonj", "কিশোরগঞ্জ"],
  ["kurigram", "কুড়িগ্রাম"],
  ["kushtia", "কুষ্টিয়া"],
  ["lakshmipur", "laxmipur", "লক্ষ্মীপুর", "লক্ষীপুর"],
  ["lalmanirhat", "লালমনিরহাট"],
  ["madaripur", "মাদারীপুর", "মাদারিপুর"],
  ["magura", "মাগুরা"],
  ["manikganj", "manikgonj", "মানিকগঞ্জ"],
  ["meherpur", "মেহেরপুর"],
  ["moulvibazar", "maulvibazar", "moulovibazar", "মৌলভীবাজার"],
  ["munshiganj", "munshigonj", "মুন্সিগঞ্জ", "মুন্সীগঞ্জ"],
  ["mymensingh", "ময়মনসিংহ"],
  ["naogaon", "নওগাঁ", "নওগা"],
  ["narail", "নড়াইল"],
  ["narsingdi", "norsingdi", "নরসিংদী", "নরসিংদি"],
  ["naryanganj", "narayanganj", "narayangonj", "নারায়ণগঞ্জ", "নারায়নগঞ্জ"],
  ["natore", "নাটোর"],
  ["netrakona", "netrokona", "নেত্রকোনা", "নেত্রকোণা"],
  ["nilphamari", "নীলফামারী", "নিলফামারী"],
  ["noakhali", "নোয়াখালী", "নোয়াখালি"],
  ["pabna", "পাবনা"],
  ["panchagarh", "পঞ্চগড়"],
  ["patuakhali", "পটুয়াখালী", "পটুয়াখালি"],
  ["pirojpur", "পিরোজপুর"],
  ["rajbari", "রাজবাড়ী", "রাজবাড়ি"],
  ["rajshahi", "রাজশাহী", "রাজশাহি"],
  ["rangamati", "রাঙামাটি", "রাঙ্গামাটি", "রাংগামাটি"],
  ["rangpur", "রংপুর"],
  ["satkhira", "সাতক্ষীরা"],
  ["shariatpur", "শরীয়তপুর", "শরিয়তপুর"],
  ["sherpur", "শেরপুর"],
  ["sirajganj", "sirajgonj", "সিরাজগঞ্জ"],
  ["sunamganj", "sunamgonj", "সুনামগঞ্জ"],
  ["sylhet", "সিলেট"],
  ["tangail", "টাঙ্গাইল", "টাংগাইল"],
  ["thakurgaon", "ঠাকুরগাঁও", "ঠাকুরগাও"],
]

// য়/ড়/ঢ় are typed either as one letter or as a base letter plus a dot; NFC
// settles on one form. Every pattern below goes through `nfc` for the same
// reason, and the message is normalized before it is read.
const nfc = (pattern: RegExp): RegExp =>
  new RegExp(pattern.source.normalize("NFC"), pattern.flags)
// "gonj" and "ganj" are the same ending spelled two ways.
const GONJ_RE = /gonj/g
const fold = (text: string): string =>
  text.normalize("NFC").toLowerCase().replace(GONJ_RE, "ganj")

const DISTRICT_ALIASES: readonly { alias: string; district: string }[] =
  BD_DISTRICTS.flatMap((names) =>
    names.map((alias) => ({ alias: fold(alias), district: names[0] })),
  ).sort((a, b) => b.alias.length - a.alias.length)

const DIGIT = "[0-9০-৯]"
const PHONE_RE = new RegExp(
  `(?:\\+?(?:88|৮৮))?[0০][ -]?[1১](?:[ -]?${DIGIT}){9}`,
  "g",
)
// A word that only announces a phone number, left behind once the number is
// taken out ("মোবাইল নাম্বার :", "Phn no:").
const PHONE_LABEL_RE = nfc(
  /(?:(?:^|[\s,.।])(?:ফোন|মোবাইল|নাম্বার|নম্বর|নাং|phn|phone|mobile|mob|number|contact|no)[\s:ঃ\-.।,~]*)+$/iu,
)
const NAME_LABEL_RE = nfc(/^(?:নাম(?!্বার)|name|nam(?![a-z]))[\s:ঃ\-.।,~]*/iu)
// Start a new line before a name, age or child word written mid-line.
const BREAK_BEFORE_RE = nfc(
  /([\s,.।!])(?=(?:নাম(?!্বার)|name\b|বয়স|age\b|boyos|ছেলে|মেয়ে|বাচ্চা))/giu,
)
// Words that name a part of an address and are followed by its value.
const FIELD_LABEL =
  "ঠিকানা|জেলা|থানা|গ্রাম|গ্ৰাম|উপজেলা|ইউনিয়ন|পোস্ট|বিভাগ|এলাকা|address|add(?![a-z])|district|thana|tana(?![a-z])|jela(?![a-z])|zila(?![a-z])|gram(?![a-z])|village".normalize(
    "NFC",
  )
const ADDRESS_LABEL = `${FIELD_LABEL}|house|road|flat|বাসা|বাড়ি|রোড`.normalize(
  "NFC",
)
const ADDRESS_WORD_RE = new RegExp(ADDRESS_LABEL, "iu")
const FIRST_ADDRESS_LABEL_RE = new RegExp(
  `(?:^|[\\s,.।])(?:${ADDRESS_LABEL})`,
  "iu",
)
// A label with nothing after it ("গ্রাম :-").
const ONLY_LABEL_RE = new RegExp(`^(?:${FIELD_LABEL})$`, "iu")
// "ঠিকানা:" / "Address -" say nothing themselves; the rest of the line does.
const PLAIN_ADDRESS_LABEL_RE = /^(?:ঠিকানা|address|add(?![a-z]))[\s:ঃ\-.।,~]*/iu
const LABEL_PUNCTUATION_RE = new RegExp(
  `(${FIELD_LABEL})\\s*[:ঃ\\-.।,~]+\\s*`,
  "giu",
)

const PRICE_RE = new RegExp(
  `${DIGIT}+\\s*\\+\\s*${DIGIT}+\\s*=|^\\s*(?:pp|price|প্রাইস|দাম)\\b|^[0-9০-৯\\s,+=]+(?:টাকা|tk|taka|৳)|টাকা|\\btk\\b`,
  "iu",
)
const ORDER_RE = nfc(
  /^\s*(?:order|অডার|অর্ডার|note|নোট)|পিস|\bpis\b|\bpcs\b|\bpiece|লেগিংস|leggings?|laggings?|খিমার|khimar|কম্বো|combo|ট্রাউজার|trouser|পায়জামা|paijama|শার্ট|গার্লস|বয়েজ|সেট(?:\s|$)|সাইজ|\bsize\b|কালার|জোড়া|এক্সচেঞ্জ/iu,
)
const AGE_RE = nfc(
  /বয়স|বছর|বচর|\byears?\b|\byrs?\b|\bage\b|\bmonths?\b|মাস(?![\u0980-\u09FF])|ইঞ্চি|\binch|\bbaby\b|বাবু|বাচ্চা|ছেলে|মেয়ে|boyos|bocor|bochor|[0-9]+\s*(?:year|month)/iu,
)
const OTHER_RE = nfc(
  /^\s*(?:messenger|whatsapp|instagram|facebook|tiktok)\s*$|লাগবে|ডেলিভারি|delivery|চার্জ|কনফার্ম|confirm|নিবো|নিবেন|পেমেন্ট|৳|ভিতরে|বাইরে|pathaben|পাঠাবেন/iu,
)
const DELIVERY_RE = /(\d+)\s*\+\s*(\d+)\s*=/
const BANGLA_DIGIT_RE = /[০-৯]/g
const BANGLA_DIGITS = "০১২৩৪৫৬৭৮৯"
const EDGE_PUNCTUATION_RE = /^[\s,.।:;\-~!…'"()]+|[\s,.।:;\-~!…'"(]+$/gu
const SPACES_RE = /[ \t\u00a0]+/g
const HAS_DIGIT_RE = /[0-9০-৯]/
const HAS_LETTER_RE = /\p{L}/u
const NAME_END_RE = /[,।.]|\s{2,}/
const WORDS_RE = /\s+/
const MAX_NAME_WORDS = 4
const MAX_DELIVERY_CHARGE = 1000

const tidy = (text: string): string =>
  text.replace(SPACES_RE, " ").replace(EDGE_PUNCTUATION_RE, "").trim()

// Lines about what was ordered: not part of the address, but worth showing.
const isRequest = (line: string): boolean =>
  PRICE_RE.test(line) || ORDER_RE.test(line) || AGE_RE.test(line)

const isJunk = (line: string): boolean => isRequest(line) || OTHER_RE.test(line)

const MAX_REQUEST_LINES = 8
const MAX_REQUEST_LINE = 160

/** The district a piece of text names, by its English name; null for none. */
export function findDistrict(text: string): string | null {
  const folded = fold(text)
  let best: { at: number; district: string } | null = null
  for (const { alias, district } of DISTRICT_ALIASES) {
    const at = folded.indexOf(alias)
    // Earliest mention wins; aliases are tried longest first, so a longer
    // name is not beaten by a shorter one found inside it.
    if (at >= 0 && (best === null || at < best.at)) {
      best = { at, district }
    }
  }
  return best?.district ?? null
}

const isDistrictName = (text: string): boolean => {
  const folded = fold(tidy(text))
  return DISTRICT_ALIASES.some(({ alias }) => alias === folded)
}

/** A short line of words only, with nothing that marks it as part of an address. */
function looksLikeName(text: string): boolean {
  const value = tidy(text)
  return (
    value.length > 1 &&
    value.split(WORDS_RE).length <= MAX_NAME_WORDS &&
    !HAS_DIGIT_RE.test(value) &&
    !ADDRESS_WORD_RE.test(value) &&
    !isDistrictName(value)
  )
}

/** Splits "name, rest of the address" where a name label started the line. */
function splitLabeledName(value: string): { name: string; rest: string } {
  const label = FIRST_ADDRESS_LABEL_RE.exec(value)
  const end = NAME_END_RE.exec(value)
  const cuts = [label?.index, end?.index].filter(
    (at): at is number => at !== undefined && at > 0,
  )
  if (cuts.length === 0) {
    return { name: tidy(value), rest: "" }
  }
  const at = Math.min(...cuts)
  return { name: tidy(value.slice(0, at)), rest: value.slice(at) }
}

/** The delivery charge of a slip written as "999+130=1129". */
function findDeliveryCharge(text: string): number | null {
  const ascii = text.replace(BANGLA_DIGIT_RE, (digit) =>
    String(BANGLA_DIGITS.indexOf(digit)),
  )
  const charge = Number(DELIVERY_RE.exec(ascii)?.[2])
  return Number.isFinite(charge) && charge > 0 && charge <= MAX_DELIVERY_CHARGE
    ? charge
    : null
}

/** Reads what it can from one message; see the note at the top of the file. */
export function extractOrderDetails(text: string): OrderDetails {
  // Each written line, cut further where a name or an age starts mid-line.
  const written = text
    .normalize("NFC")
    .replace(PHONE_RE, "\n")
    .split("\n")
    .map((line) =>
      line
        .replace(BREAK_BEFORE_RE, "$1\n")
        .split("\n")
        .map((piece) => piece.replace(PHONE_LABEL_RE, "").trim())
        .filter((piece) => tidy(piece) !== ""),
    )
  const all = written.flat()
  // What was ordered is shown as it was written: the pieces of one line that
  // are about the order stay together.
  const request = [
    ...new Set(
      written
        .map((pieces) => tidy(pieces.filter(isRequest).join(" ")))
        .filter(Boolean)
        .map((line) => line.slice(0, MAX_REQUEST_LINE)),
    ),
  ].slice(0, MAX_REQUEST_LINES)
  const lines = all.filter((line) => !isJunk(line))

  let name = ""
  const kept: string[] = []
  for (const line of lines) {
    if (!name && NAME_LABEL_RE.test(line)) {
      const found = splitLabeledName(line.replace(NAME_LABEL_RE, ""))
      name = found.name
      if (tidy(found.rest)) {
        kept.push(found.rest)
      }
    } else {
      kept.push(line)
    }
  }

  // No "নাম:" anywhere: a short first line above the address is the name, and
  // so is a short first part of a one-line "name, address".
  if (!name && kept.length > 1 && looksLikeName(kept[0])) {
    name = tidy(kept.shift() ?? "")
  } else if (!name && kept.length === 1) {
    const comma = kept[0].indexOf(",")
    if (comma > 0 && looksLikeName(kept[0].slice(0, comma))) {
      name = tidy(kept[0].slice(0, comma))
      kept[0] = kept[0].slice(comma + 1)
    }
  }

  const address = kept
    .map((line) =>
      tidy(
        tidy(line)
          .replace(PLAIN_ADDRESS_LABEL_RE, "")
          .replace(LABEL_PUNCTUATION_RE, "$1 "),
      ),
    )
    // A bare label or a stray number says nothing about where to deliver.
    .filter((piece) => HAS_LETTER_RE.test(piece) && !ONLY_LABEL_RE.test(piece))
    .join(", ")

  return {
    name,
    address,
    district: address ? findDistrict(address) : null,
    deliveryCharge: findDeliveryCharge(text),
    request,
  }
}

/** How much one reading is worth when several messages could be used. */
function scoreOrderDetails(details: OrderDetails): number {
  return (
    (details.address.length >= 8 ? 2 : 0) +
    (details.district ? 2 : 0) +
    (details.name ? 1 : 0)
  )
}

/**
 * The entry of a panel's own district list that a found district is, whatever
 * spelling the panel uses ("Chattogram" / "Chittagong"); null when it has none.
 */
export function matchPanelDistrict<T extends { name: string }>(
  district: string | null,
  panelDistricts: readonly T[],
): T | null {
  const spellings = BD_DISTRICTS.find((entry) => entry[0] === district)
  if (!spellings) {
    return null
  }
  const wanted = new Set(spellings.map(fold))
  return panelDistricts.find((entry) => wanted.has(fold(entry.name))) ?? null
}

/**
 * The most useful reading among a chat's messages. A slip written by an agent
 * wins a tie: it is the version the team already checked.
 */
export function pickOrderDetails(
  messages: readonly { text: string; fromAgent: boolean }[],
): OrderDetails | null {
  let best: { details: OrderDetails; score: number } | null = null
  let deliveryCharge: number | null = null
  let request: string[] = []
  for (const message of messages) {
    const details = extractOrderDetails(message.text)
    if (message.fromAgent) {
      deliveryCharge ??= details.deliveryCharge
    }
    if (request.length === 0) {
      request = details.request
    }
    const score = scoreOrderDetails(details) + (message.fromAgent ? 0.5 : 0)
    if (details.address && (best === null || score > best.score)) {
      best = { details, score }
    }
  }
  if (!best) {
    return null
  }
  return {
    ...best.details,
    deliveryCharge: best.details.deliveryCharge ?? deliveryCharge,
    request: best.details.request.length > 0 ? best.details.request : request,
  }
}
