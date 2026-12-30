import { describe, expect, test } from "vitest"
import { receiveMessage } from "../src/handlers/message/incomming-message"

const receive = (message: Record<string, unknown>) =>
  receiveMessage({
    ctx: { auth: { metadata: { pageId: "page-1" } } } as never,
    data: {
      integrationType: "messenger",
      integrationIdentifier: "inbox-1",
      payload: {
        object: "page",
        entry: [
          {
            id: "page-1",
            time: 1,
            messaging: [
              {
                sender: { id: "psid-1" },
                recipient: { id: "page-1" },
                timestamp: 1,
                message,
              },
            ],
          },
        ],
      },
    },
  })

describe("Messenger receiveMessage: replies to a specific message", () => {
  test("keeps which message the contact replied to", async () => {
    const result = await receive({
      mid: "mid-reply",
      text: "I will take this one",
      reply_to: { mid: "mid-photo" },
    })

    expect(result.message?.contentAttributes).toEqual({
      type: "message_reply",
      replyTo: { sourceId: "mid-photo" },
    })
    expect(result.message?.contentType).toBe("text")
  })

  test("a plain message carries no reply info", async () => {
    const result = await receive({ mid: "mid-1", text: "hello" })
    expect(result.message?.contentAttributes).toBeUndefined()
  })

  test("an unexpected reply_to shape never drops the message", async () => {
    const result = await receive({
      mid: "mid-2",
      text: "hello",
      reply_to: "not-an-object",
    })
    expect(result.message?.text).toBe("hello")
    expect(result.message?.contentAttributes).toBeUndefined()
  })
})
