import type { ContactInboxReferral } from "@chatbotx.io/database/schema"
import { describe, expect, test } from "vitest"
import { resolveAdPreview } from "../src/ads-conversion/channel-fields"

const messenger = { channel: "messenger", inboxSourceId: "1000200" }

describe("resolveAdPreview", () => {
  test("is null for a chat that did not come from a paid ad", () => {
    expect(resolveAdPreview(null, messenger)).toBeNull()
    expect(
      resolveAdPreview({ adId: "9", source: "SHORTLINK" }, messenger),
    ).toBeNull()
  })

  test("names the ad's post for Messenger and prefers the photo", () => {
    const referral: ContactInboxReferral = {
      adId: "9",
      source: "ADS",
      adTitle: "Soft shoes",
      postId: "555",
      photoUrl: "https://img.test/a.jpg",
      videoUrl: "https://img.test/b.jpg",
      raw: { secret: "never returned" },
    }
    expect(resolveAdPreview(referral, messenger)).toEqual({
      adTitle: "Soft shoes",
      sourceUrl: "https://www.facebook.com/1000200/posts/555",
      imageUrl: "https://img.test/a.jpg",
      graphPostId: "1000200_555",
    })
  })

  test("falls back to the video thumbnail and drops non-https links", () => {
    const preview = resolveAdPreview(
      {
        adId: "9",
        source: "ADS",
        sourceUrl: "javascript:alert(1)",
        photoUrl: "http://img.test/a.jpg",
        videoUrl: "https://img.test/b.jpg",
      },
      messenger,
    )
    expect(preview).toMatchObject({
      sourceUrl: null,
      imageUrl: "https://img.test/b.jpg",
      graphPostId: null,
    })
  })

  test("reads no post outside Messenger or with a non-numeric id", () => {
    const referral = { adId: "9", source: "ADS", postId: "555" }
    expect(
      resolveAdPreview(referral, { channel: "instagram", inboxSourceId: "1" })
        ?.graphPostId,
    ).toBeNull()
    expect(
      resolveAdPreview({ ...referral, postId: "5/../6" }, messenger)
        ?.graphPostId,
    ).toBeNull()
  })
})
