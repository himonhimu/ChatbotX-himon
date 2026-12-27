import { describe, expect, it } from "vitest"
import { toBrowserUploadUrl } from "@/lib/upload/browser-upload-url"

const local = { endpoint: "http://localhost:9000", bucket: "chatbotx" }

describe("toBrowserUploadUrl", () => {
  it("routes a loopback presigned URL through the app's /storage proxy", () => {
    expect(
      toBrowserUploadUrl(
        "http://localhost:9000/chatbotx/public/space/1/media-library/abc?X-Amz-Signature=s&X-Amz-Expires=300",
        local,
      ),
    ).toBe(
      "/storage/public/space/1/media-library/abc?X-Amz-Signature=s&X-Amz-Expires=300",
    )
  })

  it("leaves a publicly reachable endpoint untouched", () => {
    const url = "https://s3.example.com/chatbotx/public/a?X-Amz-Signature=s"
    expect(
      toBrowserUploadUrl(url, {
        endpoint: "https://s3.example.com",
        bucket: "chatbotx",
      }),
    ).toBe(url)
  })

  it("leaves the URL untouched when there is no custom endpoint", () => {
    const url = "https://chatbotx.s3.amazonaws.com/public/a?X-Amz-Signature=s"
    expect(toBrowserUploadUrl(url, { bucket: "chatbotx" })).toBe(url)
  })

  it("leaves a URL for another host or bucket untouched", () => {
    const otherHost = "http://localhost:9001/chatbotx/a?X-Amz-Signature=s"
    const otherBucket = "http://localhost:9000/other/a?X-Amz-Signature=s"
    expect(toBrowserUploadUrl(otherHost, local)).toBe(otherHost)
    expect(toBrowserUploadUrl(otherBucket, local)).toBe(otherBucket)
  })
})
