import { describe, expect, it } from "vitest"
import { canUseMediaLibrary } from "../src/partials/workspace"

describe("canUseMediaLibrary", () => {
  it("always allows a super admin", () => {
    expect(
      canUseMediaLibrary(
        { superAdmin: true, mediaLibraryDelete: false },
        "delete",
      ),
    ).toBe(true)
  })

  it("follows the explicit flag of a normal member", () => {
    const permissions = {
      superAdmin: false,
      mediaLibraryAdd: true,
      mediaLibraryUpdate: false,
      mediaLibraryDelete: false,
    }
    expect(canUseMediaLibrary(permissions, "add")).toBe(true)
    expect(canUseMediaLibrary(permissions, "update")).toBe(false)
    expect(canUseMediaLibrary(permissions, "delete")).toBe(false)
  })

  it("keeps members created before the flags existed working", () => {
    expect(
      canUseMediaLibrary({ superAdmin: false, contacts: true }, "add"),
    ).toBe(true)
  })

  it("refuses when there is no membership at all", () => {
    expect(canUseMediaLibrary(undefined, "add")).toBe(false)
    expect(canUseMediaLibrary(null, "delete")).toBe(false)
  })
})
