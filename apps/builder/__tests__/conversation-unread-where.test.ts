// @vitest-environment node

import { describe, expect, it } from "vitest"
import { buildConversationWhere } from "@/features/conversations/queries/build-conversation-where"

describe("buildConversationWhere — unread tag", () => {
  it("asks for an unanswered customer message, not just newer activity", () => {
    const where = buildConversationWhere("1", { tags: ["unread"] }, null)
    // Newer activity alone also matches a chat answered from another inbox.
    expect(where.lastActivityAt).toBeUndefined()
    expect(typeof where.RAW).toBe("function")
  })

  it("adds nothing without the tag", () => {
    expect(buildConversationWhere("1", {}, null).RAW).toBeUndefined()
  })
})
