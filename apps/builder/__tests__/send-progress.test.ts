import { describe, expect, test } from "vitest"
import {
  hasSending,
  RUN_GAP_MS,
  SENDING_WINDOW_MS,
  sendProgress,
  sendStatusOf,
} from "@/features/messages/lib/send-progress"

const NOW = new Date("2026-12-30T10:00:00.000Z").getTime()

const agentMessage = (
  secondsAgo: number,
  over: { sourceId?: string | null; sendError?: string | null } = {},
) => ({
  messageType: "outgoing",
  senderType: "user",
  sourceId: null,
  sendError: null,
  createdAt: new Date(NOW - secondsAgo * 1000),
  ...over,
})

describe("sendStatusOf", () => {
  test("an agent message with no channel id yet is still sending", () => {
    expect(sendStatusOf(agentMessage(5), NOW)).toBe("sending")
  })

  test("the channel id means it was sent", () => {
    expect(sendStatusOf(agentMessage(5, { sourceId: "m_1" }), NOW)).toBe("sent")
  })

  test("an error wins over everything else", () => {
    expect(
      sendStatusOf(agentMessage(5, { sourceId: "m_1", sendError: "x" }), NOW),
    ).toBe("failed")
  })

  test("stops claiming 'sending' once the window has passed", () => {
    const old = agentMessage(SENDING_WINDOW_MS / 1000 + 1)
    expect(sendStatusOf(old, NOW)).toBeNull()
    expect(hasSending([old], NOW)).toBe(false)
  })

  test("says nothing about incoming, bot or deleted messages", () => {
    expect(
      sendStatusOf({ ...agentMessage(5), messageType: "incoming" }, NOW),
    ).toBeNull()
    expect(
      sendStatusOf({ ...agentMessage(5), senderType: "bot" }, NOW),
    ).toBeNull()
    expect(
      sendStatusOf({ ...agentMessage(5), deletedAt: new Date(NOW) }, NOW),
    ).toBeNull()
  })
})

describe("sendProgress", () => {
  test("is null when nothing is waiting", () => {
    expect(
      sendProgress([agentMessage(20, { sourceId: "m_1" })], NOW),
    ).toBeNull()
  })

  test("counts the batch going out, including the ones already sent", () => {
    const messages = [
      agentMessage(12, { sourceId: "m_1" }),
      agentMessage(11, { sourceId: "m_2" }),
      agentMessage(10, { sendError: "Request timed out" }),
      agentMessage(9),
      agentMessage(8),
    ]
    expect(sendProgress(messages, NOW)).toEqual({
      total: 5,
      sent: 2,
      waiting: 2,
      failed: 1,
    })
  })

  test("a later message sent ahead of an earlier one still counts", () => {
    const messages = [agentMessage(9), agentMessage(8, { sourceId: "m_2" })]
    expect(sendProgress(messages, NOW)).toEqual({
      total: 2,
      sent: 1,
      waiting: 1,
      failed: 0,
    })
  })

  test("leaves out older replies and anything before the customer spoke", () => {
    const messages = [
      agentMessage(RUN_GAP_MS / 1000 + 60, { sourceId: "m_old" }),
      agentMessage(30, { sourceId: "m_before" }),
      { ...agentMessage(20), messageType: "incoming", senderType: "contact" },
      agentMessage(10, { sourceId: "m_1" }),
      agentMessage(5),
    ]
    expect(sendProgress(messages, NOW)).toEqual({
      total: 2,
      sent: 1,
      waiting: 1,
      failed: 0,
    })
  })
})
