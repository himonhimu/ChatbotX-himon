import {
  canCreateWorkspace,
  canManageTeamUsers,
  canSyncHistory,
  canUseMediaLibrary,
  isMemberInactive,
} from "@chatbotx.io/database/partials"
import { describe, expect, it } from "vitest"

describe("canUseMediaLibrary", () => {
  it("always allows a super admin", () => {
    const permissions = { superAdmin: true, mediaLibraryDelete: false }
    expect(canUseMediaLibrary(permissions, "delete")).toBe(true)
  })

  it("follows the explicit flag for everyone else", () => {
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

  it("keeps older members, who have no flags, working", () => {
    const legacy = { superAdmin: false, contacts: true }
    expect(canUseMediaLibrary(legacy, "add")).toBe(true)
    expect(canUseMediaLibrary(legacy, "delete")).toBe(true)
  })

  it("refuses when there is no membership at all", () => {
    expect(canUseMediaLibrary(undefined, "add")).toBe(false)
    expect(canUseMediaLibrary(null, "delete")).toBe(false)
  })
})

describe("canCreateWorkspace", () => {
  const member = (permissions: Record<string, unknown>, role = "agent") => ({
    role,
    permissions,
  })

  it("allows someone who has no workspace yet", () => {
    expect(canCreateWorkspace([])).toBe(true)
  })

  it("allows owners, super admins and members never told no", () => {
    expect(canCreateWorkspace([member({}, "owner")])).toBe(true)
    expect(
      canCreateWorkspace([
        member({ superAdmin: true, createWorkspace: false }),
      ]),
    ).toBe(true)
    expect(canCreateWorkspace([member({ contacts: true })])).toBe(true)
  })

  it("refuses only when every membership says no", () => {
    const denied = member({ superAdmin: false, createWorkspace: false })
    expect(canCreateWorkspace([denied])).toBe(false)
    expect(canCreateWorkspace([denied, denied])).toBe(false)
    expect(
      canCreateWorkspace([denied, member({ createWorkspace: true })]),
    ).toBe(true)
  })
})

describe("canSyncHistory", () => {
  it("always allows a super admin", () => {
    expect(canSyncHistory({ superAdmin: true, syncHistory: false })).toBe(true)
  })

  it("refuses only an explicit false", () => {
    expect(canSyncHistory({ superAdmin: false, syncHistory: false })).toBe(
      false,
    )
    expect(canSyncHistory({ superAdmin: false, syncHistory: true })).toBe(true)
    // Members created before the flag existed keep what they could do.
    expect(canSyncHistory({ superAdmin: false })).toBe(true)
  })

  it("refuses someone with no membership", () => {
    expect(canSyncHistory(null)).toBe(false)
  })
})

describe("canManageTeamUsers", () => {
  it("always allows a super admin", () => {
    expect(canManageTeamUsers({ superAdmin: true }, "create")).toBe(true)
  })

  it("needs the explicit flag for everyone else", () => {
    const permissions = { superAdmin: false, teamUserUpdate: true }
    expect(canManageTeamUsers(permissions, "update")).toBe(true)
    expect(canManageTeamUsers(permissions, "create")).toBe(false)
    expect(canManageTeamUsers(null, "update")).toBe(false)
  })
})

describe("isMemberInactive", () => {
  it("is true only for an explicit flag", () => {
    expect(isMemberInactive({ inactive: true })).toBe(true)
    expect(isMemberInactive({ inactive: false })).toBe(false)
    expect(isMemberInactive({})).toBe(false)
    expect(isMemberInactive(null)).toBe(false)
  })
})
