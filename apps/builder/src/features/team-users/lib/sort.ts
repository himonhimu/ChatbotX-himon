export const TEAM_USER_SORTS = [
  "default",
  "workingFirst",
  "nameAsc",
  "nameDesc",
  "activeFirst",
  "inactiveFirst",
] as const

export type TeamUserSort = (typeof TEAM_USER_SORTS)[number]

type SortableUser = {
  userId: string
  name: string | null
  email: string
  active: boolean
}

const label = (user: SortableUser) => (user.name?.trim() || user.email).trim()

const byName = (a: SortableUser, b: SortableUser) =>
  label(a).localeCompare(label(b), undefined, { sensitivity: "base" })

/** A sorted copy of the Team users list; ties fall back to the name. */
export function sortTeamUsers<T extends SortableUser>(
  users: readonly T[],
  sort: TeamUserSort,
  liveUserIds: ReadonlySet<string>,
): T[] {
  const list = [...users]
  const flagFirst = (flag: (user: T) => boolean) =>
    list.sort((a, b) => Number(flag(b)) - Number(flag(a)) || byName(a, b))

  switch (sort) {
    case "workingFirst":
      return flagFirst((user) => liveUserIds.has(user.userId))
    case "nameAsc":
      return list.sort(byName)
    case "nameDesc":
      return list.sort((a, b) => byName(b, a))
    case "activeFirst":
      return flagFirst((user) => user.active)
    case "inactiveFirst":
      return flagFirst((user) => !user.active)
    default:
      return list
  }
}
