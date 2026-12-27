import { describe, expect, it } from "vitest"
import {
  MAX_MEDIA_FILE_NAME_LENGTH,
  resolveRenamedFileName,
} from "../src/media-library/file-name"

describe("resolveRenamedFileName", () => {
  it("keeps the original extension when the new name drops it", () => {
    expect(resolveRenamedFileName("voice-1.m4a", "Greeting")).toBe(
      "Greeting.m4a",
    )
  })

  it("leaves a name that already ends with the extension alone", () => {
    expect(resolveRenamedFileName("photo.JPG", "  price list.jpg ")).toBe(
      "price list.jpg",
    )
  })

  it("accepts any name when the original had no extension", () => {
    expect(resolveRenamedFileName("untitled", "Size chart")).toBe("Size chart")
  })

  it("rejects an empty name", () => {
    expect(resolveRenamedFileName("voice.m4a", "   ")).toBeNull()
  })

  it("caps the length without losing the extension", () => {
    const renamed = resolveRenamedFileName("voice.m4a", "a".repeat(400))
    expect(renamed).toHaveLength(MAX_MEDIA_FILE_NAME_LENGTH)
    expect(renamed?.endsWith(".m4a")).toBe(true)
  })
})
