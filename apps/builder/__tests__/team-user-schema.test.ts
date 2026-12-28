import { describe, expect, it } from "vitest"
import {
  createTeamUserRequest,
  DEFAULT_TEAM_USER_PERMISSIONS,
  generateTeamUserPassword,
  updateTeamUserRequest,
} from "@/features/team-users/schema"

const NO_LOOK_ALIKES = /^[A-HJ-NP-Za-km-z2-9]+$/
const NO_PERMISSIONS = Object.fromEntries(
  Object.keys(DEFAULT_TEAM_USER_PERMISSIONS).map((key) => [key, false]),
)

describe("team user requests", () => {
  const valid = {
    name: " Sadia ",
    email: "sadia@example.com",
    password: "long-enough",
    permissions: DEFAULT_TEAM_USER_PERMISSIONS,
  }

  it("accepts a complete new user and trims the name", () => {
    const parsed = createTeamUserRequest.parse(valid)
    expect(parsed.name).toBe("Sadia")
  })

  it("rejects a short password, a bad email and no permissions", () => {
    expect(
      createTeamUserRequest.safeParse({ ...valid, password: "short" }).success,
    ).toBe(false)
    expect(
      createTeamUserRequest.safeParse({ ...valid, email: "not-an-email" })
        .success,
    ).toBe(false)
    expect(
      createTeamUserRequest.safeParse({ ...valid, permissions: NO_PERMISSIONS })
        .success,
    ).toBe(false)
  })

  it("lets an edit keep the password by leaving it empty", () => {
    const edit = { name: "Sadia", permissions: DEFAULT_TEAM_USER_PERMISSIONS }
    expect(
      updateTeamUserRequest.safeParse({ ...edit, password: "" }).success,
    ).toBe(true)
    expect(
      updateTeamUserRequest.safeParse({ ...edit, password: "short" }).success,
    ).toBe(false)
  })
})

describe("generateTeamUserPassword", () => {
  it("makes a valid password with no look-alike characters", () => {
    const password = generateTeamUserPassword()
    expect(password).toHaveLength(12)
    expect(password).toMatch(NO_LOOK_ALIKES)
    expect(generateTeamUserPassword()).not.toBe(password)
  })
})

describe("team user panel user id", () => {
  const base = {
    name: "Rahim",
    password: "",
    permissions: { ...DEFAULT_TEAM_USER_PERMISSIONS },
  }

  it("takes digits or nothing", () => {
    for (const panelUserId of ["", "7", "123456789"]) {
      expect(
        updateTeamUserRequest.safeParse({ ...base, panelUserId }).success,
      ).toBe(true)
    }
    for (const panelUserId of ["7a", "-1", "1.5", "1234567890"]) {
      expect(
        updateTeamUserRequest.safeParse({ ...base, panelUserId }).success,
      ).toBe(false)
    }
  })
})
