import { describe, expect, test } from "vitest"
import { generateAuthUrl } from "../src/apis/auth"

describe("generateAuthUrl", () => {
  test("asks Facebook to rerequest previously declined permissions", () => {
    const authUrl = generateAuthUrl({
      clientId: "client-id",
      redirectUrl: "https://example.com/callback",
      stateParams: { workspaceId: "workspace-id" },
    })

    expect(new URL(authUrl).searchParams.get("auth_type")).toBe("rerequest")
  })

  test("does not request page_events (invalid on apps without the Events use case)", () => {
    const authUrl = generateAuthUrl({
      clientId: "client-id",
      redirectUrl: "https://example.com/callback",
    })

    expect(
      new URL(authUrl).searchParams.get("scope")?.split(","),
    ).not.toContain("page_events")
  })
})
