import { describe, expect, it } from "vitest"
import { sortTeamUsers } from "@/features/team-users/lib/sort"

const users = [
  { userId: "1", name: "Rahim", email: "r@x.io", active: true },
  { userId: "2", name: null, email: "anika@x.io", active: false },
  { userId: "3", name: "karim", email: "k@x.io", active: true },
]
const live = new Set(["3"])
const ids = (list: { userId: string }[]) => list.map((user) => user.userId)

describe("sortTeamUsers", () => {
  it("keeps the given order by default and never mutates the input", () => {
    expect(ids(sortTeamUsers(users, "default", live))).toEqual(["1", "2", "3"])
    sortTeamUsers(users, "nameDesc", live)
    expect(ids(users)).toEqual(["1", "2", "3"])
  })

  it("sorts by name, using the email when there is no name", () => {
    expect(ids(sortTeamUsers(users, "nameAsc", live))).toEqual(["2", "3", "1"])
    expect(ids(sortTeamUsers(users, "nameDesc", live))).toEqual(["1", "3", "2"])
  })

  it("puts people working now first, then by name", () => {
    expect(ids(sortTeamUsers(users, "workingFirst", live))).toEqual([
      "3",
      "2",
      "1",
    ])
  })

  it("sorts by active and inactive", () => {
    expect(ids(sortTeamUsers(users, "activeFirst", live))).toEqual([
      "3",
      "1",
      "2",
    ])
    expect(ids(sortTeamUsers(users, "inactiveFirst", live))).toEqual([
      "2",
      "3",
      "1",
    ])
  })
})
