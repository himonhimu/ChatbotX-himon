import { describe, expect, it } from "vitest"
import { savedAttachmentName } from "@/features/media-library/lib/saved-name"

const at = new Date(2026, 11, 27, 11, 5)

describe("savedAttachmentName", () => {
  it("keeps a real file name", () => {
    expect(
      savedAttachmentName({
        name: "price-list.jpg",
        fileType: "image",
        mimeType: "image/jpeg",
        messageCreatedAt: at,
      }),
    ).toBe("price-list.jpg")
  })

  it("names an unnamed voice message from its kind and time", () => {
    expect(
      savedAttachmentName({
        name: null,
        fileType: "audio",
        mimeType: "audio/mp4",
        messageCreatedAt: at,
      }),
    ).toBe("voice-2026-12-27-1105.m4a")
  })

  it("names an unnamed image and ignores mime parameters", () => {
    expect(
      savedAttachmentName({
        name: "",
        fileType: "image",
        mimeType: "image/png; charset=binary",
        messageCreatedAt: at,
      }),
    ).toBe("image-2026-12-27-1105.png")
  })

  it("adds an extension to a name that has none", () => {
    expect(
      savedAttachmentName({
        name: "11841624378294272",
        fileType: "video",
        mimeType: "video/mp4",
        messageCreatedAt: at,
      }),
    ).toBe("11841624378294272-2026-12-27-1105.mp4")
  })
})
