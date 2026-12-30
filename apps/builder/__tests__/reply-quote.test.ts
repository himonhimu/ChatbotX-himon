import { describe, expect, test } from "vitest"
import {
  rememberEarlySourceId,
  withEarlySourceId,
} from "@/features/chat/store/chat-store"
import {
  replyTargetSourceId,
  resolveReplyQuotes,
} from "@/features/messages/lib/reply-quote"

const message = (over: Record<string, unknown>) =>
  ({
    id: "1",
    messageType: "incoming",
    sourceId: null,
    contentAttributes: null,
    ...over,
  }) as never

describe("replyTargetSourceId", () => {
  test("reads the quoted message id from a reply", () => {
    expect(
      replyTargetSourceId({
        type: "message_reply",
        replyTo: { sourceId: "m_a" },
      }),
    ).toBe("m_a")
  })

  test("ignores everything that is not a reply", () => {
    expect(replyTargetSourceId(null)).toBeUndefined()
    expect(replyTargetSourceId({ latitude: "1" })).toBeUndefined()
    expect(
      replyTargetSourceId({ type: "story_reply", story: { id: "s" } }),
    ).toBeUndefined()
    expect(
      replyTargetSourceId({ type: "message_reply", replyTo: {} }),
    ).toBeUndefined()
  })
})

describe("resolveReplyQuotes", () => {
  const reply = { type: "message_reply", replyTo: { sourceId: "m_photo" } }

  test("links a reply to the loaded message it quotes", () => {
    const quotes = resolveReplyQuotes([
      message({ id: "10", messageType: "outgoing", sourceId: "m_photo" }),
      message({ id: "11", sourceId: "m_reply", contentAttributes: reply }),
    ])
    expect(quotes.size).toBe(1)
    expect(quotes.get("11")?.message?.id).toBe("10")
  })

  test("still marks a reply whose quoted message is not loaded", () => {
    const quotes = resolveReplyQuotes([
      message({ id: "11", sourceId: "m_reply", contentAttributes: reply }),
    ])
    expect(quotes.get("11")).toEqual({ message: null })
  })
})

describe("a 'sent' notice that arrives before its message", () => {
  test("is applied when the message shows up, once", () => {
    const early = new Map<string, string>()
    rememberEarlySourceId(early, "20", "m_sent")

    expect(withEarlySourceId(early, { id: "20", sourceId: null })).toEqual({
      id: "20",
      sourceId: "m_sent",
    })
    expect(early.size).toBe(0)
  })

  test("never replaces an id the message already has", () => {
    const early = new Map([["20", "m_sent"]])
    expect(
      withEarlySourceId(early, { id: "20", sourceId: "m_real" }).sourceId,
    ).toBe("m_real")
  })
})
