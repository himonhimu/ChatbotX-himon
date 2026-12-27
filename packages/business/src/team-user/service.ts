import {
  and,
  asc,
  type DatabaseClient,
  db,
  eq,
  inArray,
  isUniqueViolationError,
  ne,
} from "@chatbotx.io/database/client"
import {
  isMemberInactive,
  type WorkspaceMemberPermissions,
} from "@chatbotx.io/database/partials"
import {
  accountModel,
  sessionModel,
  userModel,
  workspaceMemberModel,
  workspaceModel,
} from "@chatbotx.io/database/schema"
import type { UserModel } from "@chatbotx.io/database/types"
import { createId } from "@chatbotx.io/utils"
import { BaseService } from "../base.service"
import { ChatbotXException, notFoundException } from "../errors"
import { isSuperAdmin } from "../user/utils"
import { workspaceService } from "../workspace/service"
import {
  workspaceMemberCacheTag,
  workspaceMemberService,
} from "../workspace-member/service"

const CREDENTIAL_PROVIDER = "credential"

const DEFAULT_NOTIFICATION_TYPES = {
  notifyAdmin: true,
  newMessageToHuman: true,
  newOrder: true,
}
const DEFAULT_NOTIFICATION_CHANNELS = {
  messenger: true,
  email: true,
  telegram: true,
  browser: true,
}

export const teamUserErrorCodes = [
  "emailInUse",
  "passwordNotManaged",
  "ownerLocked",
  "selfLocked",
] as const
export type TeamUserErrorCode = (typeof teamUserErrorCodes)[number]

const teamUserError = (code: TeamUserErrorCode, message: string) =>
  new ChatbotXException(message, code, 400)

export type TeamUserRow = {
  memberId: string
  userId: string
  name: string | null
  email: string
  role: string
  permissions: WorkspaceMemberPermissions
  // False once deactivated: no access to the workspace until reactivated.
  active: boolean
  // Whether the person asking may set this login's name and password — see
  // `canManageLogin`. Always false for the owner.
  passwordManaged: boolean
}

/** One row of the platform admin's list of every login on the server. */
export type PlatformLoginRow = {
  userId: string
  name: string | null
  email: string
  createdAt: Date
  workspaceCount: number
}

const PLATFORM_LOGIN_LIST_LIMIT = 1000

/**
 * Workspace users whose login is created and managed by a workspace admin:
 * the admin picks the email, the password and the permissions, and the person
 * signs in with them straight away (no invitation, no email verification).
 *
 * The caller hashes the password (`better-auth/crypto`) and passes the hash —
 * this package has no dependency on the auth layer. Authorization (the caller
 * must be a workspace super admin) is the app layer's job.
 */
class TeamUserService extends BaseService {
  async list(input: {
    workspaceId: string
    // Who is looking: decides which rows report `passwordManaged`.
    actorUserId: string
  }): Promise<TeamUserRow[]> {
    const [members, privileged] = await Promise.all([
      db.query.workspaceMemberModel.findMany({
        where: { workspaceId: input.workspaceId },
        with: { user: true },
        orderBy: { createdAt: "asc" },
      }),
      this.isOwnerOrPlatformAdmin(input.actorUserId, input.workspaceId),
    ])

    return await Promise.all(
      members.map(async (member) => ({
        memberId: member.id,
        userId: member.userId,
        name: member.user.name,
        email: member.user.email,
        role: member.role,
        permissions: member.permissions,
        active: !isMemberInactive(member.permissions),
        passwordManaged:
          member.role !== "owner" &&
          (await this.canManageLogin(
            member.user,
            input.workspaceId,
            privileged,
          )),
      })),
    )
  }

  async create(input: {
    workspaceId: string
    name: string
    email: string
    passwordHash: string
    permissions: WorkspaceMemberPermissions
  }): Promise<{ memberId: string; userId: string }> {
    const email = input.email.trim().toLowerCase()
    const workspace = await workspaceService.findById({
      id: input.workspaceId,
    })
    // Owner-derived, never from request input — see docs/tenancy.md.
    const tenantId = await workspaceService.resolveTenantForOwner(
      workspace.ownerId,
    )

    const existing = await db.query.userModel.findFirst({
      where: { email, tenantId },
    })
    // An existing login may only be taken over when it has access to nothing
    // (e.g. a team user that was removed earlier). Anything else is somebody's
    // real account and its password must never be replaced from here.
    if (existing && !(await this.isSoleWorkspace(existing, null))) {
      throw teamUserError("emailInUse", "This email is already in use")
    }

    try {
      const result = await db.transaction(async (tx) => {
        const userId = existing
          ? existing.id
          : await this.insertUser(tx, { email, name: input.name, tenantId })

        if (existing) {
          await tx
            .update(userModel)
            .set({
              name: input.name,
              emailVerified: true,
              mustChangePassword: false,
            })
            .where(eq(userModel.id, userId))
        }
        await this.setPassword(tx, { userId, tenantId }, input.passwordHash)

        const member = await workspaceMemberService.create({
          tx,
          data: {
            id: createId(),
            workspaceId: input.workspaceId,
            userId,
            role: "agent",
            permissions: input.permissions,
            notificationTypes: DEFAULT_NOTIFICATION_TYPES,
            notificationChannels: DEFAULT_NOTIFICATION_CHANNELS,
          },
        })
        return { memberId: member.id, userId }
      })

      await this.invalidateCacheTags([
        workspaceMemberCacheTag(result.userId),
        `workspaces:${input.workspaceId}:workspace-members`,
      ])
      await this.audit("create", `created team user ${input.name}`)
      return result
    } catch (error) {
      // Lost a race against another create of the same email.
      if (isUniqueViolationError(error)) {
        throw teamUserError("emailInUse", "This email is already in use")
      }
      throw error
    }
  }

  async update(input: {
    workspaceId: string
    memberId: string
    // Who is making the change — see `canManageLogin`.
    actorUserId: string
    name: string
    permissions: WorkspaceMemberPermissions
    // Set only when the admin typed a new password.
    passwordHash?: string
  }): Promise<void> {
    const member = await db.query.workspaceMemberModel.findFirst({
      where: { id: input.memberId, workspaceId: input.workspaceId },
      with: { user: true },
    })
    if (!member) {
      throw notFoundException("Team user not found")
    }
    if (member.role === "owner") {
      throw teamUserError("ownerLocked", "The owner cannot be changed here")
    }

    const managed = await this.canManageLogin(
      member.user,
      input.workspaceId,
      await this.isOwnerOrPlatformAdmin(input.actorUserId, input.workspaceId),
    )
    if (input.passwordHash && !managed) {
      throw teamUserError(
        "passwordNotManaged",
        "This person also uses another workspace, so their password cannot be set here",
      )
    }

    await db.transaction(async (tx) => {
      await workspaceMemberService.update({
        tx,
        id: member.id,
        workspaceId: input.workspaceId,
        // The active state is not the form's to change: carry it over.
        data: {
          permissions: {
            ...input.permissions,
            inactive: isMemberInactive(member.permissions),
          },
        },
      })

      // The display name follows the same rule as the password.
      if (managed && input.name !== member.user.name) {
        await tx
          .update(userModel)
          .set({ name: input.name })
          .where(eq(userModel.id, member.userId))
      }

      if (input.passwordHash) {
        await this.replacePassword(tx, member.user, input.passwordHash)
      }
    })

    await this.invalidateCacheTags([
      workspaceMemberCacheTag(member.userId),
      `workspaces:${input.workspaceId}:workspace-members`,
    ])
    await this.audit(
      "update",
      `updated team user ${member.user.name ?? member.user.email}`,
    )
  }

  /**
   * Switches a member on or off. Off means no access to this workspace and
   * being signed out at once; if this was the only place the login reached,
   * `isSignInBlocked` then refuses every new sign-in until switched back on.
   */
  async setActive(input: {
    workspaceId: string
    memberId: string
    actorUserId: string
    active: boolean
  }): Promise<void> {
    const member = await db.query.workspaceMemberModel.findFirst({
      where: { id: input.memberId, workspaceId: input.workspaceId },
      with: { user: true },
    })
    if (!member) {
      throw notFoundException("Team user not found")
    }
    if (member.role === "owner") {
      throw teamUserError("ownerLocked", "The owner cannot be deactivated")
    }
    if (member.userId === input.actorUserId) {
      throw teamUserError("selfLocked", "You cannot deactivate yourself")
    }

    await db.transaction(async (tx) => {
      await workspaceMemberService.update({
        tx,
        id: member.id,
        workspaceId: input.workspaceId,
        data: {
          permissions: { ...member.permissions, inactive: !input.active },
        },
      })
      if (!input.active) {
        await tx
          .delete(sessionModel)
          .where(eq(sessionModel.userId, member.userId))
      }
    })

    await this.invalidateCacheTags([
      workspaceMemberCacheTag(member.userId),
      `workspaces:${input.workspaceId}:workspace-members`,
    ])
    await this.audit(
      "update",
      `${input.active ? "activated" : "deactivated"} team user ${member.user.name ?? member.user.email}`,
    )
  }

  /**
   * True when a login must be refused: it belongs to at least one workspace,
   * every one of those memberships is deactivated, it owns no workspace, and
   * it is not the platform admin. Someone with no workspace at all (a fresh
   * sign-up) is not blocked.
   */
  async isSignInBlocked(userId: string): Promise<boolean> {
    const memberships = await db
      .select({
        role: workspaceMemberModel.role,
        permissions: workspaceMemberModel.permissions,
      })
      .from(workspaceMemberModel)
      .where(eq(workspaceMemberModel.userId, userId))
    if (
      memberships.length === 0 ||
      memberships.some(
        (member) =>
          member.role === "owner" || !isMemberInactive(member.permissions),
      )
    ) {
      return false
    }

    const user = await db.query.userModel.findFirst({ where: { id: userId } })
    return !(user && isSuperAdmin(user))
  }

  /** Every login on the server, oldest first. Platform admin only. */
  async listPlatformLogins(): Promise<PlatformLoginRow[]> {
    const users = await db
      .select({
        userId: userModel.id,
        name: userModel.name,
        email: userModel.email,
        createdAt: userModel.createdAt,
      })
      .from(userModel)
      .orderBy(asc(userModel.createdAt))
      .limit(PLATFORM_LOGIN_LIST_LIMIT)
    if (users.length === 0) {
      return []
    }

    const memberships = await db
      .select({ userId: workspaceMemberModel.userId })
      .from(workspaceMemberModel)
      .where(
        inArray(
          workspaceMemberModel.userId,
          users.map((user) => user.userId),
        ),
      )
    const workspaceCounts = new Map<string, number>()
    for (const { userId } of memberships) {
      workspaceCounts.set(userId, (workspaceCounts.get(userId) ?? 0) + 1)
    }

    return users.map((user) => ({
      ...user,
      workspaceCount: workspaceCounts.get(user.userId) ?? 0,
    }))
  }

  /**
   * Sets any login's password and signs that person out everywhere. The app
   * layer must have confirmed the caller is the platform admin.
   */
  async setPasswordAsPlatformAdmin(input: {
    userId: string
    passwordHash: string
  }): Promise<void> {
    const user = await db.query.userModel.findFirst({
      where: { id: input.userId },
    })
    if (!user) {
      throw notFoundException("User not found")
    }

    await db.transaction((tx) =>
      this.replacePassword(tx, user, input.passwordHash),
    )
    await this.audit("update", `set a new password for ${user.email}`)
  }

  /** New password, no forced change, and every existing session ended. */
  private async replacePassword(
    tx: DatabaseClient,
    user: Pick<UserModel, "id" | "tenantId">,
    passwordHash: string,
  ): Promise<void> {
    await this.setPassword(
      tx,
      { userId: user.id, tenantId: user.tenantId },
      passwordHash,
    )
    await tx
      .update(userModel)
      .set({ mustChangePassword: false })
      .where(eq(userModel.id, user.id))
    // Sign the person out everywhere: the old password no longer works.
    await tx.delete(sessionModel).where(eq(sessionModel.userId, user.id))
  }

  /** The workspace owner, or the platform admin. */
  private async isOwnerOrPlatformAdmin(
    actorUserId: string,
    workspaceId: string,
  ): Promise<boolean> {
    const [actor, workspace] = await Promise.all([
      db.query.userModel.findFirst({ where: { id: actorUserId } }),
      workspaceService.findById({ id: workspaceId }),
    ])
    if (!actor) {
      return false
    }
    return workspace.ownerId === actor.id || isSuperAdmin(actor)
  }

  /**
   * Whether a member's name and password may be set from this workspace.
   *
   * Any Super Admin may do it for a login that reaches nothing but this
   * workspace. Only the owner or the platform admin may do it for someone who
   * also uses another workspace — otherwise a Super Admin here could take
   * over a login that opens workspaces they have no access to. The platform
   * admin's own login is never settable from a workspace.
   */
  private async canManageLogin(
    user: Pick<UserModel, "id" | "email">,
    workspaceId: string,
    actorIsOwnerOrPlatformAdmin: boolean,
  ): Promise<boolean> {
    if (isSuperAdmin(user)) {
      return false
    }
    return (
      actorIsOwnerOrPlatformAdmin ||
      (await this.isSoleWorkspace(user, workspaceId))
    )
  }

  /**
   * True when `workspaceId` is the only place this login reaches (or, with
   * `null`, when it reaches nothing at all): no other membership, no owned
   * workspace, and not the platform admin.
   */
  private async isSoleWorkspace(
    user: Pick<UserModel, "id" | "email">,
    workspaceId: string | null,
  ): Promise<boolean> {
    if (isSuperAdmin(user)) {
      return false
    }

    const [otherMembership, ownedWorkspace] = await Promise.all([
      db
        .select({ id: workspaceMemberModel.id })
        .from(workspaceMemberModel)
        .where(
          and(
            eq(workspaceMemberModel.userId, user.id),
            workspaceId
              ? ne(workspaceMemberModel.workspaceId, workspaceId)
              : undefined,
          ),
        )
        .limit(1),
      db
        .select({ id: workspaceModel.id })
        .from(workspaceModel)
        .where(eq(workspaceModel.ownerId, user.id))
        .limit(1),
    ])

    return otherMembership.length === 0 && ownedWorkspace.length === 0
  }

  private async insertUser(
    tx: DatabaseClient,
    values: { email: string; name: string; tenantId: string },
  ): Promise<string> {
    const [created] = await tx
      .insert(userModel)
      .values({
        ...values,
        // The admin vouches for the address; nobody is emailed.
        emailVerified: true,
        mustChangePassword: false,
      })
      .returning({ id: userModel.id })
    if (!created) {
      throw new ChatbotXException("Failed to create user", "createFailed", 500)
    }
    return created.id
  }

  private async setPassword(
    tx: DatabaseClient,
    owner: { userId: string; tenantId: string },
    passwordHash: string,
  ): Promise<void> {
    const updated = await tx
      .update(accountModel)
      .set({ password: passwordHash })
      .where(
        and(
          eq(accountModel.userId, owner.userId),
          eq(accountModel.providerId, CREDENTIAL_PROVIDER),
        ),
      )
      .returning({ id: accountModel.id })
    if (updated.length > 0) {
      return
    }

    await tx.insert(accountModel).values({
      accountId: owner.userId,
      providerId: CREDENTIAL_PROVIDER,
      password: passwordHash,
      userId: owner.userId,
      tenantId: owner.tenantId,
    })
  }
}

export const teamUserService = new TeamUserService()
