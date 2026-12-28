import { describe, expect, it, vi } from "vitest"

vi.mock("@chatbotx.io/filesystem", () => ({
  uploader: {
    endpoint: "http://localhost:9000",
    bucketName: "chatbotx",
    getPresignedDownload: vi.fn(
      async (path: string) =>
        `http://localhost:9000/chatbotx/${path}?X-Amz-Expires=3600&X-Amz-Signature=s`,
    ),
  },
}))

import {
  presignReachableDownload,
  toReachableSignedUrl,
} from "../src/storage/signed-download"

const local = { endpoint: "http://localhost:9000", bucket: "chatbotx" }
const signed =
  "http://localhost:9000/chatbotx/public/ws/1/2026/12/28/abc?X-Amz-Expires=3600&X-Amz-Signature=s"

describe("toReachableSignedUrl", () => {
  it("routes a loopback signed URL through the public storage URL", () => {
    expect(
      toReachableSignedUrl(signed, {
        ...local,
        storageUrl: "https://chat.example.com/storage/",
      }),
    ).toBe(
      "https://chat.example.com/storage/public/ws/1/2026/12/28/abc?X-Amz-Expires=3600&X-Amz-Signature=s",
    )
  })

  it("keeps an encoded key and the signed query byte for byte", () => {
    const url =
      "http://localhost:9000/chatbotx/public/a%20b%20(1).jpg?X-Amz-Credential=chatbotx%2F20261228&X-Amz-Signature=s"
    expect(
      toReachableSignedUrl(url, {
        ...local,
        storageUrl: "https://chat.example.com/storage",
      }),
    ).toBe(
      "https://chat.example.com/storage/public/a%20b%20(1).jpg?X-Amz-Credential=chatbotx%2F20261228&X-Amz-Signature=s",
    )
  })

  it("leaves a publicly reachable endpoint untouched", () => {
    const url = "https://s3.example.com/chatbotx/public/a?X-Amz-Signature=s"
    expect(
      toReachableSignedUrl(url, {
        endpoint: "https://s3.example.com",
        bucket: "chatbotx",
        storageUrl: "https://chat.example.com/storage/",
      }),
    ).toBe(url)
  })

  it("leaves the URL untouched when the public storage URL is loopback too", () => {
    expect(
      toReachableSignedUrl(signed, {
        ...local,
        storageUrl: "http://localhost:3123/storage/",
      }),
    ).toBe(signed)
  })

  it("leaves the URL untouched without a custom endpoint", () => {
    expect(
      toReachableSignedUrl(signed, {
        bucket: "chatbotx",
        storageUrl: "https://chat.example.com/storage/",
      }),
    ).toBe(signed)
  })
})

describe("presignReachableDownload", () => {
  it("presigns and rewrites in one step", async () => {
    await expect(
      presignReachableDownload("public/a", "https://chat.example.com/storage/"),
    ).resolves.toBe(
      "https://chat.example.com/storage/public/a?X-Amz-Expires=3600&X-Amz-Signature=s",
    )
  })
})
