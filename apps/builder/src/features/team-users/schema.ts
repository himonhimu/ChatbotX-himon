import { workspaceMemberPermissionsSchema } from "@chatbotx.io/database/partials"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { z } from "zod"

export const TEAM_USER_PASSWORD_MIN = 8
export const TEAM_USER_PASSWORD_MAX = 128

const permissions = workspaceMemberPermissionsSchema.refine(
  (value) => Object.values(value).some(Boolean),
  { message: "At least one permission must be selected." },
)
const name = z.string().trim().min(1).max(100)
const password = z
  .string()
  .min(TEAM_USER_PASSWORD_MIN)
  .max(TEAM_USER_PASSWORD_MAX)

// The person's user id in the order panel, typed as digits; empty for none.
// Left out entirely, an edit keeps whatever is saved.
const panelUserId = z
  .string()
  .trim()
  .regex(/^\d{0,9}$/)
  .optional()

export const createTeamUserRequest = z.object({
  name,
  panelUserId,
  email: z.email().trim().max(254),
  password,
  permissions,
})
export type CreateTeamUserRequest = z.infer<typeof createTeamUserRequest>

export const updateTeamUserRequest = z.object({
  name,
  panelUserId,
  // Empty keeps the current password.
  password: z.union([z.literal(""), password]),
  permissions,
})
export type UpdateTeamUserRequest = z.infer<typeof updateTeamUserRequest>

// The member is part of the input (not a bound argument) because one list
// renders a switch per row.
export const setTeamUserActiveRequest = z.object({
  memberId: zodBigintAsString(),
  active: z.boolean(),
})

/** What a new team user gets by default: the inbox, and nothing else. */
export const DEFAULT_TEAM_USER_PERMISSIONS = {
  superAdmin: false,
  analytics: false,
  flows: false,
  contacts: true,
  onlyAssignedContacts: false,
  emailAndPhone: true,
  broadcast: false,
  ecommerce: false,
  mediaLibraryAdd: true,
  mediaLibraryUpdate: true,
  mediaLibraryDelete: false,
  createWorkspace: false,
  syncHistory: false,
  teamUserCreate: false,
  teamUserUpdate: false,
  reports: false,
} satisfies z.infer<typeof workspaceMemberPermissionsSchema>

const PASSWORD_ALPHABET =
  "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789"

/** A random password without look-alike characters (no 0/O, 1/l/I). */
export function generateTeamUserPassword(length = 12): string {
  const bytes = crypto.getRandomValues(new Uint32Array(length))
  return Array.from(
    bytes,
    (value) => PASSWORD_ALPHABET[value % PASSWORD_ALPHABET.length],
  ).join("")
}
