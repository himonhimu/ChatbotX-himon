import { describe, expect, it } from "vitest"
import {
  containsPattern,
  excerptAround,
  normalizeSearchKeyword,
} from "../src/message/search"

describe("normalizeSearchKeyword", () => {
  it("trims and keeps a usable keyword", () => {
    expect(normalizeSearchKeyword("  blue shirt ")).toBe("blue shirt")
  })

  it("refuses a keyword too short to search for", () => {
    expect(normalizeSearchKeyword(" a ")).toBeNull()
    expect(normalizeSearchKeyword("")).toBeNull()
  })

  it("cuts an oversized keyword", () => {
    expect(normalizeSearchKeyword("x".repeat(500))).toHaveLength(100)
  })
})

describe("containsPattern", () => {
  it("wraps the keyword for a contains match", () => {
    expect(containsPattern("size")).toBe("%size%")
  })

  it("makes the keyword's own wildcards literal", () => {
    expect(containsPattern("50%_off\\now")).toBe("%50\\%\\_off\\\\now%")
  })
})

describe("excerptAround", () => {
  it("returns a short message whole, on one line", () => {
    expect(excerptAround("hello\n  there   friend", "there")).toBe(
      "hello there friend",
    )
  })

  it("keeps the match visible in a long message", () => {
    const text = `${"lorem ".repeat(60)}the red jacket ${"ipsum ".repeat(60)}`
    const excerpt = excerptAround(text, "RED JACKET", 80)
    expect(excerpt.toLowerCase()).toContain("red jacket")
    expect(excerpt.startsWith("…")).toBe(true)
    expect(excerpt.endsWith("…")).toBe(true)
    expect(excerpt.length).toBeLessThanOrEqual(82)
  })

  it("starts at the beginning when the match is early", () => {
    const excerpt = excerptAround(
      `price list ${"word ".repeat(80)}`,
      "price",
      60,
    )
    expect(excerpt.startsWith("price list")).toBe(true)
    expect(excerpt.endsWith("…")).toBe(true)
  })

  it("ends at the end when the match is late", () => {
    const excerpt = excerptAround(
      `${"word ".repeat(80)}thanks a lot`,
      "lot",
      60,
    )
    expect(excerpt.startsWith("…")).toBe(true)
    expect(excerpt.endsWith("thanks a lot")).toBe(true)
  })
})
