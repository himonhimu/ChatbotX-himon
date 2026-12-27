import { describe, expect, test } from "vitest"
import {
  pageReactionSourceId,
  resolveMessageReactions,
} from "@/features/messages/lib/reactions"

const message = (id: string, sourceId: string, minute: number) => ({
  id,
  sourceId,
  messageType: "outgoing",
  text: "hello",
  createdAt: new Date(2026, 0, 1, 10, minute),
})

const reaction = (
  id: string,
  targetSourceId: string,
  action: "react" | "unreact",
  minute: number,
  emoji = "😆",
) => ({
  id,
  sourceId: `${targetSourceId}-reaction-${action}`,
  messageType: "activity",
  text: action === "react" ? `Reacted ${emoji}` : "Removed a reaction",
  createdAt: new Date(2026, 0, 1, 10, minute),
})

describe("resolveMessageReactions", () => {
  test("pins the emoji on the reacted message and hides the activity row", () => {
    const result = resolveMessageReactions([
      message("1", "m_a", 0),
      message("2", "m_b", 1),
      reaction("3", "m_a", "react", 2),
    ])

    expect([...result.byMessageId]).toEqual([["1", { contact: "😆" }]])
    expect([...result.hiddenMessageIds]).toEqual(["3"])
  })

  test("a later unreact clears the reaction and both rows stay hidden", () => {
    const result = resolveMessageReactions([
      message("1", "m_a", 0),
      reaction("2", "m_a", "react", 1),
      reaction("3", "m_a", "unreact", 2),
    ])

    expect(result.byMessageId.size).toBe(0)
    expect([...result.hiddenMessageIds]).toEqual(["2", "3"])
  })

  test("a react newer than the unreact wins regardless of list order", () => {
    const result = resolveMessageReactions([
      message("1", "m_a", 0),
      reaction("3", "m_a", "react", 5, "❤️"),
      reaction("2", "m_a", "unreact", 2),
    ])

    expect(result.byMessageId.get("1")).toEqual({ contact: "❤️" })
  })

  test("keeps the activity row visible when the reacted message is not loaded", () => {
    const result = resolveMessageReactions([
      message("1", "m_a", 0),
      reaction("2", "m_missing", "react", 1),
    ])

    expect(result.byMessageId.size).toBe(0)
    expect(result.hiddenMessageIds.size).toBe(0)
  })

  test("ignores ordinary activity rows", () => {
    const result = resolveMessageReactions([
      message("1", "m_a", 0),
      {
        id: "2",
        sourceId: null,
        messageType: "activity",
        text: "Conversation assigned",
        createdAt: new Date(2026, 0, 1, 10, 1),
      },
    ])

    expect(result.hiddenMessageIds.size).toBe(0)
  })

  test("keeps the Page's reaction separate from the contact's on one message", () => {
    const at = new Date(2026, 0, 1, 10, 3)
    const result = resolveMessageReactions([
      message("1", "m_a", 0),
      reaction("2", "m_a", "react", 1, "😆"),
      {
        id: "3",
        sourceId: pageReactionSourceId("m_a", "react", at.getTime()),
        messageType: "activity",
        text: "Reacted 👍",
        createdAt: at,
      },
    ])

    expect(result.byMessageId.get("1")).toEqual({ contact: "😆", page: "👍" })
    expect([...result.hiddenMessageIds]).toEqual(["2", "3"])
  })

  test("the Page removing its reaction leaves the contact's in place", () => {
    const reactAt = new Date(2026, 0, 1, 10, 3)
    const unreactAt = new Date(2026, 0, 1, 10, 4)
    const result = resolveMessageReactions([
      message("1", "m_a", 0),
      reaction("2", "m_a", "react", 1, "😆"),
      {
        id: "3",
        sourceId: pageReactionSourceId("m_a", "react", reactAt.getTime()),
        messageType: "activity",
        text: "Reacted 👍",
        createdAt: reactAt,
      },
      {
        id: "4",
        sourceId: pageReactionSourceId("m_a", "unreact", unreactAt.getTime()),
        messageType: "activity",
        text: "Removed a reaction",
        createdAt: unreactAt,
      },
    ])

    expect(result.byMessageId.get("1")).toEqual({ contact: "😆" })
  })
})
