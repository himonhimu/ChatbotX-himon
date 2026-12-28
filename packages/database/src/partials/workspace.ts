import { z } from "zod"

export const SMART_RESPONSE_DELAY_OPTIONS = [
  3, 5, 10, 15, 20, 30, 45, 60, 120, 180,
] as const
export type SmartResponseDelayOption =
  (typeof SMART_RESPONSE_DELAY_OPTIONS)[number]

export const isSmartResponseDelayOption = (
  value: unknown,
): value is SmartResponseDelayOption =>
  typeof value === "number" &&
  (SMART_RESPONSE_DELAY_OPTIONS as readonly number[]).includes(value)

export const workspaceMemberRoles = z.enum(["owner", "agent"])
export type WorkspaceMemberRole = z.infer<typeof workspaceMemberRoles>

/**
 * Controls how often the workspace's Default Reply flow may fire for the
 * same contact/channel (ContactInbox). Windows are **rolling**, not
 * calendar-based:
 * - `allTime` — no throttling, fires on every unanswered message (today's behavior).
 * - `oncePerHour` — at most once per rolling 3600s window per ContactInbox.
 * - `oncePerDay` — at most once per rolling 86400s window per ContactInbox.
 */
export const defaultReplyFrequencies = z.enum([
  "allTime",
  "oncePerHour",
  "oncePerDay",
])
export type DefaultReplyFrequency = z.infer<typeof defaultReplyFrequencies>

export const workspaceMemberPermissionsSchema = z.object({
  superAdmin: z.boolean(),
  analytics: z.boolean(),
  flows: z.boolean(),
  contacts: z.boolean(),
  onlyAssignedContacts: z.boolean(),
  emailAndPhone: z.boolean(),
  broadcast: z.boolean(),
  ecommerce: z.boolean(),
  // Media Library write access. Optional because rows written before these
  // flags existed do not carry them — read them with `canUseMediaLibrary`,
  // never directly.
  mediaLibraryAdd: z.boolean().optional(),
  mediaLibraryUpdate: z.boolean().optional(),
  mediaLibraryDelete: z.boolean().optional(),
  // Whether this person may create workspaces of their own. Optional for the
  // same reason — read it with `canCreateWorkspace`.
  createWorkspace: z.boolean().optional(),
  // Whether this person may start or resume a channel history sync. Optional
  // for the same reason — read it with `canSyncHistory`.
  syncHistory: z.boolean().optional(),
  // Whether this person may create team users / edit them (permissions,
  // password, active state). Missing means "no" — read them with
  // `canManageTeamUsers`.
  teamUserCreate: z.boolean().optional(),
  teamUserUpdate: z.boolean().optional(),
  // Whether this person may open the workspace Reports page (orders and
  // activity per user). Missing means "no" — read it with `canViewReports`.
  reports: z.boolean().optional(),
  // Not a permission: marks a deactivated member. An inactive member has no
  // access to the workspace at all — read it with `isMemberInactive`, and
  // change it only through `teamUserService.setActive`.
  inactive: z.boolean().optional(),
})
export type WorkspaceMemberPermissions = z.infer<
  typeof workspaceMemberPermissionsSchema
>

export const mediaLibraryActions = ["add", "update", "delete"] as const
export type MediaLibraryAction = (typeof mediaLibraryActions)[number]

export const mediaLibraryPermissionKey = {
  add: "mediaLibraryAdd",
  update: "mediaLibraryUpdate",
  delete: "mediaLibraryDelete",
} as const satisfies Record<
  MediaLibraryAction,
  keyof WorkspaceMemberPermissions
>

/**
 * Whether a member may add to, change (rename/move) or delete from the Media
 * Library. A super admin always may. A missing flag means "allowed": members
 * created before the flags existed keep what they could already do, and only
 * an explicit `false` takes it away. Everyone with workspace access can still
 * browse and pick files.
 */
export function canUseMediaLibrary(
  permissions: Record<string, unknown> | null | undefined,
  action: MediaLibraryAction,
): boolean {
  if (!permissions) {
    return false
  }
  return (
    permissions.superAdmin === true ||
    permissions[mediaLibraryPermissionKey[action]] !== false
  )
}

/**
 * Whether a member may start or resume a channel history sync (the inbox
 * "Sync history" dialog). Same rule as the Media Library flags: a super admin
 * always may, and only an explicit `false` takes it away.
 */
export function canSyncHistory(
  permissions: Record<string, unknown> | null | undefined,
): boolean {
  if (!permissions) {
    return false
  }
  return permissions.superAdmin === true || permissions.syncHistory !== false
}

/**
 * Whether a member may open the workspace Reports page. A super admin always
 * may; anyone else needs the explicit flag (a missing flag means "no").
 */
export function canViewReports(
  permissions: Record<string, unknown> | null | undefined,
): boolean {
  if (!permissions) {
    return false
  }
  return permissions.superAdmin === true || permissions.reports === true
}

export const teamUserActions = ["create", "update"] as const
export type TeamUserAction = (typeof teamUserActions)[number]

const teamUserPermissionKey = {
  create: "teamUserCreate",
  update: "teamUserUpdate",
} as const satisfies Record<TeamUserAction, keyof WorkspaceMemberPermissions>

/**
 * Whether a member may create team users, or edit them. A super admin always
 * may; anyone else needs the explicit flag (a missing flag means "no").
 */
export function canManageTeamUsers(
  permissions: Record<string, unknown> | null | undefined,
  action: TeamUserAction,
): boolean {
  if (!permissions) {
    return false
  }
  return (
    permissions.superAdmin === true ||
    permissions[teamUserPermissionKey[action]] === true
  )
}

/** A deactivated member: no access to the workspace until reactivated. */
export function isMemberInactive(
  permissions: Record<string, unknown> | null | undefined,
): boolean {
  return permissions?.inactive === true
}

export const workspaceMemberNotificationTypesSchema = z.object({
  notifyAdmin: z.boolean(),
  newMessageToHuman: z.boolean(),
  newOrder: z.boolean(),
})
export type WorkspaceMemberNotificationTypes = z.infer<
  typeof workspaceMemberNotificationTypesSchema
>

export const workspaceMemberNotificationChannelsSchema = z.object({
  messenger: z.boolean(),
  email: z.boolean(),
  telegram: z.boolean(),
  browser: z.boolean(),
})
export type WorkspaceMemberNotificationChannels = z.infer<
  typeof workspaceMemberNotificationChannelsSchema
>

/**
 * Whether someone may create a new workspace, judged from every workspace
 * they belong to. Someone with no workspace yet (a fresh sign-up) may. After
 * that it takes one membership that allows it: being an owner or super admin
 * there, or not having been told no — a missing flag means "allowed", so
 * members who predate the flag keep what they could already do. Only a person
 * whose every membership says `createWorkspace: false` is refused.
 */
export function canCreateWorkspace(
  memberships: ReadonlyArray<{
    role: string
    permissions: Record<string, unknown> | null | undefined
  }>,
): boolean {
  if (memberships.length === 0) {
    return true
  }
  return memberships.some(
    (member) =>
      member.role === "owner" ||
      member.permissions?.superAdmin === true ||
      member.permissions?.createWorkspace !== false,
  )
}
