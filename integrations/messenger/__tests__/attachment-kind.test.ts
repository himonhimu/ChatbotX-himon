import { describe, expect, test } from "vitest"
import { resolveAttachmentKind } from "../src/apis/attachment"

describe("resolveAttachmentKind", () => {
  test("files a voice clip as audio even though the CDN serves video/mp4", () => {
    expect(resolveAttachmentKind("audio", "video/mp4")).toEqual({
      fileType: "audio",
      mimeType: "audio/mp4",
    })
  })

  test("keeps an audio mime type untouched", () => {
    expect(resolveAttachmentKind("audio", "audio/mpeg")).toEqual({
      fileType: "audio",
      mimeType: "audio/mpeg",
    })
  })

  test("still files a real video as video", () => {
    expect(resolveAttachmentKind("video", "video/mp4")).toEqual({
      fileType: "video",
      mimeType: "video/mp4",
    })
  })

  test("goes by the mime type for every other attachment type", () => {
    expect(resolveAttachmentKind("image", "image/png")).toEqual({
      fileType: "image",
      mimeType: "image/png",
    })
    expect(resolveAttachmentKind("file", "video/mp4")).toEqual({
      fileType: "video",
      mimeType: "video/mp4",
    })
  })
})
