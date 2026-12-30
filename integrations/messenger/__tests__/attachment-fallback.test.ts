import { describe, expect, it, vi } from "vitest"
import {
  isAttachmentFetchTimeout,
  linkedAttachments,
  sendWithAttachmentFallback,
} from "../src/handlers/message/outgoing-message/attachment-fallback"
import type { FacebookMessage } from "../src/schema"

const timeout = () =>
  Object.assign(
    new Error(
      "(#-2 - 2018386) (#-2) Timeout while uploading the message attachment; please try again later.",
    ),
    { subCode: 2_018_386 },
  )
const image = (url: string) => ({
  type: "image" as const,
  payload: { url, is_reusable: true },
})
const sent = (id: string) => ({ recipient_id: "1", message_id: id })

describe("isAttachmentFetchTimeout", () => {
  it("knows Meta's download timeout by subcode or by text", () => {
    expect(isAttachmentFetchTimeout(timeout())).toBe(true)
    expect(
      isAttachmentFetchTimeout(
        new Error("Timeout while uploading the message attachment"),
      ),
    ).toBe(true)
    expect(
      isAttachmentFetchTimeout(
        Object.assign(new Error("(#100 - 2018007) Upload failed"), {
          subCode: 2_018_007,
        }),
      ),
    ).toBe(true)
    expect(
      isAttachmentFetchTimeout(
        new Error(
          "Request timed out: POST https://graph.facebook.com/v25.0/me/messages",
        ),
      ),
    ).toBe(true)
    expect(isAttachmentFetchTimeout(new Error("(#10) outside window"))).toBe(
      false,
    )
    expect(isAttachmentFetchTimeout("nope")).toBe(false)
  })
})

describe("linkedAttachments", () => {
  it("lists linked files, and nothing for text, templates or saved ids", () => {
    expect(
      linkedAttachments({
        attachments: [image("https://a"), image("https://b")],
      }),
    ).toEqual([
      { type: "image", url: "https://a" },
      { type: "image", url: "https://b" },
    ])
    expect(linkedAttachments({ text: "hi" })).toEqual([])
    expect(
      linkedAttachments({
        attachment: { type: "template", payload: { template_type: "button" } },
      } as FacebookMessage),
    ).toEqual([])
    expect(
      linkedAttachments({
        attachment: { type: "image", payload: { attachment_id: "9" } },
      }),
    ).toEqual([])
  })
})

describe("sendWithAttachmentFallback", () => {
  it("sends once when nothing goes wrong", async () => {
    const send = vi.fn().mockResolvedValue(sent("m1"))
    const upload = vi.fn()
    const result = await sendWithAttachmentFallback({
      message: { attachment: image("https://a") },
      send,
      upload,
    })
    expect(result).toEqual([sent("m1")])
    expect(upload).not.toHaveBeenCalled()
  })

  it("uploads every file first, then sends each by id", async () => {
    const order: string[] = []
    const send = vi
      .fn()
      .mockImplementationOnce(() => Promise.reject(timeout()))
      .mockImplementation((message: FacebookMessage) => {
        order.push(`send:${message.attachment?.payload.attachment_id}`)
        return Promise.resolve(sent(`m-${order.length}`))
      })
    const upload = vi.fn(({ url }: { url: string }) => {
      order.push(`upload:${url}`)
      return Promise.resolve(`id-${url.at(-1)}`)
    })
    const quickReplies = [
      { content_type: "text" as const, title: "Yes", payload: "y" },
    ]
    const result = await sendWithAttachmentFallback({
      message: {
        attachments: [image("https://a"), image("https://b")],
        quick_replies: quickReplies,
      },
      send,
      upload,
    })
    expect(order).toEqual([
      "upload:https://a",
      "upload:https://b",
      "send:id-a",
      "send:id-b",
    ])
    expect(result).toHaveLength(2)
    // Sent one by one, never as a group, with quick replies on the last only.
    expect(send.mock.calls[1][0]).toEqual({
      attachment: { type: "image", payload: { attachment_id: "id-a" } },
    })
    expect(send.mock.calls[2][0]).toEqual({
      attachment: { type: "image", payload: { attachment_id: "id-b" } },
      quick_replies: quickReplies,
    })
  })

  it("keeps the first error when the upload fails, and sends nothing more", async () => {
    const first = timeout()
    const send = vi.fn().mockRejectedValue(first)
    const upload = vi.fn().mockRejectedValue(new Error("no route"))
    await expect(
      sendWithAttachmentFallback({
        message: { attachments: [image("https://a"), image("https://b")] },
        send,
        upload,
      }),
    ).rejects.toBe(first)
    expect(send).toHaveBeenCalledTimes(1)
  })

  it("does not step in for other errors or for plain text", async () => {
    const other = new Error("(#10) outside the allowed window")
    const upload = vi.fn()
    await expect(
      sendWithAttachmentFallback({
        message: { attachment: image("https://a") },
        send: vi.fn().mockRejectedValue(other),
        upload,
      }),
    ).rejects.toBe(other)
    await expect(
      sendWithAttachmentFallback({
        message: { text: "hi" },
        send: vi.fn().mockRejectedValue(timeout()),
        upload,
      }),
    ).rejects.toThrow("Timeout")
    expect(upload).not.toHaveBeenCalled()
  })
})
