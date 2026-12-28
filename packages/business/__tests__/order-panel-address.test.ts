import { describe, expect, it } from "vitest"
import {
  extractOrderDetails,
  findDistrict,
  matchPanelDistrict,
  pickOrderDetails,
} from "../src/order-panel/address"

// Every name, number and address below is made up.
describe("extractOrderDetails", () => {
  it("reads a labelled Bangla message, one field per line", () => {
    expect(
      extractOrderDetails(
        "নাম: করিম উদ্দিন\nমোবাইল নাম্বার :- 01700000001\nজেলা :- কুমিল্লা\nথানা :- লাকসাম\nগ্রাম :- পূর্বপাড়া\nবয়স: ৭ বছর",
      ),
    ).toEqual({
      name: "করিম উদ্দিন",
      address: "জেলা কুমিল্লা, থানা লাকসাম, গ্রাম পূর্বপাড়া",
      district: "comilla",
      deliveryCharge: null,
      request: ["বয়স: ৭ বছর"],
    })
  })

  it("reads an agent's slip and its delivery charge", () => {
    expect(
      extractOrderDetails(
        "Order~ 10 pis laggings combo age 5-6\n\nRina Akter\n01700000002\nHouse 4, Road 9, Mirpur, Dhaka\nMessenger\nPp: 999+70=1069",
      ),
    ).toEqual({
      name: "Rina Akter",
      address: "House 4, Road 9, Mirpur, Dhaka",
      district: "dhaka",
      deliveryCharge: 70,
      request: ["Order~ 10 pis laggings combo age 5-6", "Pp: 999+70=1069"],
    })
  })

  it("splits everything written on one line", () => {
    expect(
      extractOrderDetails(
        "নাম সুমন জেলা ফেনী থানা সদর এলাকা স্কুল রোড ০১৭০০০০০০০৩ বয়স ৯ বছর",
      ),
    ).toMatchObject({
      name: "সুমন",
      address: "জেলা ফেনী থানা সদর এলাকা স্কুল রোড",
      district: "feni",
    })
  })

  it("takes a short first part as the name when nothing is labelled", () => {
    expect(
      extractOrderDetails(
        "Mitu, College Road, Chashara, Narayanganj 01700000004",
      ),
    ).toMatchObject({
      name: "Mitu",
      address: "College Road, Chashara, Narayanganj",
      district: "naryanganj",
    })
  })

  it("does not mistake a district for a name", () => {
    expect(
      extractOrderDetails("Dhaka, Malibag hajipara\n01700000005"),
    ).toMatchObject({ name: "", address: "Dhaka, Malibag hajipara" })
  })

  it("drops leftover phone labels, empty labels and note lines", () => {
    expect(
      extractOrderDetails(
        "নাম.. রফিক\nফোন,নাম্বার... 01700000006\nঠিকানা... বাজার রোড\nগ্রাম :-\nজেলা মাগুরা\nNote : (3-4)\nAdd: 130",
      ),
    ).toMatchObject({ name: "রফিক", address: "বাজার রোড, জেলা মাগুরা" })
  })

  it("reads ঃ as a colon and does not take মাসুদ for a month", () => {
    expect(
      extractOrderDetails("নামঃ মাসুদ রানা\nজেলাঃ যশোর\n01700000010\n১৮ মাস"),
    ).toEqual({
      name: "মাসুদ রানা",
      address: "জেলা যশোর",
      district: "jessore",
      deliveryCharge: null,
      request: ["১৮ মাস"],
    })
  })

  it("finds nothing in a message that is only a number", () => {
    expect(extractOrderDetails("01700000007")).toEqual({
      name: "",
      address: "",
      district: null,
      deliveryCharge: null,
      request: [],
    })
  })
})

describe("findDistrict", () => {
  it.each([
    ["Raozan, Chattagram", "chattogram"],
    ["চট্টগ্রাম থানা হাটহাজারী", "chattogram"],
    ["Jela.hobigonj", "habiganj"],
    ["Rupatoli, Barishal.", "barisal"],
    ["কক্সবাজার উখিয়া", "cox's bazar"],
    ["Banasree block B", null],
  ])("%s → %s", (text, district) => {
    expect(findDistrict(text)).toBe(district)
  })
})

describe("matchPanelDistrict", () => {
  const panel = [
    { name: "Chittagong", districtId: 2 },
    { name: "Naryanganj", districtId: 3 },
  ]

  it("finds the panel's entry whatever spelling it uses", () => {
    expect(matchPanelDistrict("chattogram", panel)?.districtId).toBe(2)
    expect(matchPanelDistrict("naryanganj", panel)?.districtId).toBe(3)
    expect(matchPanelDistrict("dhaka", panel)).toBeNull()
    expect(matchPanelDistrict(null, panel)).toBeNull()
  })
})

describe("pickOrderDetails", () => {
  const customer = "নাম সুমি\nজেলা সিলেট\nগ্রাম উত্তরপাড়া\n01700000008"
  const slip = `অডার ১০ পিস ৫ বছর\n${customer}\nMessenger\nPp:1000+130=1130 tk`

  it("prefers the agent's slip and keeps its delivery charge", () => {
    expect(
      pickOrderDetails([
        { text: customer, fromAgent: false },
        { text: slip, fromAgent: true },
      ]),
    ).toEqual({
      name: "সুমি",
      address: "জেলা সিলেট, গ্রাম উত্তরপাড়া",
      district: "sylhet",
      deliveryCharge: 130,
      request: ["অডার ১০ পিস ৫ বছর", "Pp:1000+130=1130 tk"],
    })
  })

  it("falls back to another message's order lines", () => {
    expect(
      pickOrderDetails([
        { text: customer, fromAgent: false },
        { text: "৫ পিস লেগিংস ৮ বছর 01700000008", fromAgent: false },
      ])?.request,
    ).toEqual(["৫ পিস লেগিংস ৮ বছর"])
  })

  it("answers null when no message has an address", () => {
    expect(
      pickOrderDetails([{ text: "01700000009", fromAgent: false }]),
    ).toBeNull()
  })
})
