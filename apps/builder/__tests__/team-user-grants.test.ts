import type { WorkspaceMemberPermissions } from "@chatbotx.io/database/partials"
import { describe, expect, it } from "vitest"
import {
  canGrantPermission,
  canManageTarget,
  isWithinGrantable,
} from "@/features/team-users/lib/grants"

const base: WorkspaceMemberPermissions = {
  superAdmin: false,
  analytics: false,
  flows: false,
  contacts: false,
  onlyAssignedContacts: false,
  emailAndPhone: false,
  broadcast: false,
  ecommerce: false,
  mediaLibraryAdd: false,
  mediaLibraryUpdate: false,
  mediaLibraryDelete: false,
  createWorkspace: false,
  syncHistory: false,
  teamUserCreate: false,
  teamUserUpdate: false,
  reports: false,
}
const superAdmin = { ...base, superAdmin: true }
// May edit users, and holds the inbox and broadcasts.
const delegate = {
  ...base,
  contacts: true,
  broadcast: true,
  teamUserUpdate: true,
}

describe("canGrantPermission", () => {
  it("lets a super admin grant anything", () => {
    expect(canGrantPermission(superAdmin, "superAdmin")).toBe(true)
    expect(canGrantPermission(superAdmin, "teamUserCreate")).toBe(true)
  })

  it("lets anyone else pass on only what they hold", () => {
    expect(canGrantPermission(delegate, "broadcast")).toBe(true)
    expect(canGrantPermission(delegate, "flows")).toBe(false)
  })

  it("treats assigned-only contacts as covered by full contacts access", () => {
    expect(canGrantPermission(delegate, "onlyAssignedContacts")).toBe(true)
  })

  it("never lets a non super admin hand out user management or super admin", () => {
    expect(canGrantPermission(delegate, "superAdmin")).toBe(false)
    expect(canGrantPermission(delegate, "teamUserUpdate")).toBe(false)
    expect(canGrantPermission(delegate, "teamUserCreate")).toBe(false)
  })
})

describe("isWithinGrantable", () => {
  it("accepts a subset of the actor's permissions", () => {
    expect(isWithinGrantable(delegate, { ...base, contacts: true })).toBe(true)
  })

  it("refuses anything beyond them", () => {
    expect(isWithinGrantable(delegate, { ...base, flows: true })).toBe(false)
    expect(isWithinGrantable(delegate, superAdmin)).toBe(false)
  })

  it("counts flags that default to allowed when missing", () => {
    // No syncHistory key at all means the member may sync.
    const { syncHistory: _omitted, ...legacy } = { ...base, contacts: true }
    expect(isWithinGrantable(delegate, legacy)).toBe(false)
  })
})

describe("canManageTarget", () => {
  it("lets a super admin manage anyone", () => {
    expect(canManageTarget(superAdmin, superAdmin)).toBe(true)
  })

  it("keeps a delegate away from more powerful colleagues", () => {
    expect(canManageTarget(delegate, { ...base, contacts: true })).toBe(true)
    expect(canManageTarget(delegate, superAdmin)).toBe(false)
    // Another delegate holds a permission this one cannot grant.
    expect(canManageTarget(delegate, delegate)).toBe(false)
  })
})
