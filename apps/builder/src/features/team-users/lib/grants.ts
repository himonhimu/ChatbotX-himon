import {
  canManageTeamUsers,
  canSyncHistory,
  canUseMediaLibrary,
  type WorkspaceMemberPermissions,
} from "@chatbotx.io/database/partials"

/** Every switch the team user form can show. */
export const TEAM_USER_PERMISSION_KEYS = [
  "superAdmin",
  "analytics",
  "flows",
  "contacts",
  "onlyAssignedContacts",
  "emailAndPhone",
  "broadcast",
  "ecommerce",
  "mediaLibraryAdd",
  "mediaLibraryUpdate",
  "mediaLibraryDelete",
  "createWorkspace",
  "syncHistory",
  "teamUserCreate",
  "teamUserUpdate",
  "reports",
] as const
export type TeamUserPermissionKey = (typeof TEAM_USER_PERMISSION_KEYS)[number]

type Permissions = WorkspaceMemberPermissions

/**
 * Whether these permissions include `key` in practice. Several flags default
 * to "allowed" when missing (members who predate them), so reading the raw
 * value is not enough — each goes through its own rule.
 */
export function holdsPermission(
  permissions: Permissions,
  key: TeamUserPermissionKey,
): boolean {
  if (permissions.superAdmin) {
    return true
  }
  switch (key) {
    case "mediaLibraryAdd":
      return canUseMediaLibrary(permissions, "add")
    case "mediaLibraryUpdate":
      return canUseMediaLibrary(permissions, "update")
    case "mediaLibraryDelete":
      return canUseMediaLibrary(permissions, "delete")
    case "createWorkspace":
      return permissions.createWorkspace !== false
    case "syncHistory":
      return canSyncHistory(permissions)
    case "teamUserCreate":
      return canManageTeamUsers(permissions, "create")
    case "teamUserUpdate":
      return canManageTeamUsers(permissions, "update")
    default:
      return permissions[key] === true
  }
}

// Only a Super Admin hands these out — otherwise someone who may edit users
// could make more people like themselves, or promote anyone to Super Admin.
const SUPER_ADMIN_ONLY: readonly TeamUserPermissionKey[] = [
  "superAdmin",
  "teamUserCreate",
  "teamUserUpdate",
]

/**
 * Whether `actor` may switch `key` on or off for someone else. A Super Admin
 * may switch anything. Anyone else may only pass on what they hold
 * themselves; "only assigned contacts" is a narrower form of contacts access,
 * so holding full contacts access covers it.
 */
export function canGrantPermission(
  actor: Permissions,
  key: TeamUserPermissionKey,
): boolean {
  if (actor.superAdmin) {
    return true
  }
  if (SUPER_ADMIN_ONLY.includes(key)) {
    return false
  }
  if (key === "onlyAssignedContacts") {
    return (
      holdsPermission(actor, "contacts") ||
      holdsPermission(actor, "onlyAssignedContacts")
    )
  }
  return holdsPermission(actor, key)
}

/** True when nothing in `permissions` goes beyond what `actor` may grant. */
export function isWithinGrantable(
  actor: Permissions,
  permissions: Permissions,
): boolean {
  return TEAM_USER_PERMISSION_KEYS.every(
    (key) =>
      !holdsPermission(permissions, key) || canGrantPermission(actor, key),
  )
}

/**
 * Whether `actor` may edit, deactivate or set the password of a member with
 * `target` permissions. Someone who is not a Super Admin may only manage
 * people who hold no more than they could grant — otherwise resetting a more
 * powerful colleague's password would be a way to borrow their access.
 */
export function canManageTarget(
  actor: Permissions,
  target: Permissions,
): boolean {
  return actor.superAdmin === true || isWithinGrantable(actor, target)
}
