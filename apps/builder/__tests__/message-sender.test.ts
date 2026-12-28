import { describe, expect, it } from "vitest"
import {
  resolveSenderKind,
  resolveSenderLabel,
} from "@/features/messages/lib/sender"

const labels = {
  customer: "Customer",
  mbi: "MBI",
  bot: "Bot",
  unknownUser: "Team member",
}
const names = new Map([["7", "Asha"]])

describe("resolveSenderKind", () => {
  it("names the customer for an incoming message", () => {
    expect(
      resolveSenderKind({
        messageType: "incoming",
        senderType: "contact",
        senderId: "1",
      }),
    ).toBe("customer")
  })

  it("tells a panel send from one made outside the panel", () => {
    expect(
      resolveSenderKind({
        messageType: "outgoing",
        senderType: "user",
        senderId: "7",
      }),
    ).toBe("user")
    expect(
      resolveSenderKind({
        messageType: "outgoing",
        senderType: "user",
        senderId: null,
      }),
    ).toBe("mbi")
  })

  it("treats automation as the bot", () => {
    for (const senderType of ["bot", "api", "system"]) {
      expect(resolveSenderKind({ messageType: "outgoing", senderType })).toBe(
        "bot",
      )
    }
  })

  it("has no sender for activity rows", () => {
    expect(
      resolveSenderKind({ messageType: "activity", senderType: "contact" }),
    ).toBeNull()
  })
})

describe("resolveSenderLabel", () => {
  it("uses the team member's name", () => {
    expect(
      resolveSenderLabel(
        { messageType: "outgoing", senderType: "user", senderId: "7" },
        names,
        labels,
      ),
    ).toBe("Asha")
  })

  it("falls back for a member who left the workspace", () => {
    expect(
      resolveSenderLabel(
        { messageType: "outgoing", senderType: "user", senderId: "99" },
        names,
        labels,
      ),
    ).toBe("Team member")
  })

  it("labels the other kinds", () => {
    expect(
      resolveSenderLabel(
        { messageType: "outgoing", senderType: "user", senderId: null },
        names,
        labels,
      ),
    ).toBe("MBI")
    expect(
      resolveSenderLabel(
        { messageType: "incoming", senderType: "contact", senderId: "1" },
        names,
        labels,
      ),
    ).toBe("Customer")
    expect(
      resolveSenderLabel(
        { messageType: "activity", senderType: "user", senderId: "7" },
        names,
        labels,
      ),
    ).toBeNull()
  })
})
