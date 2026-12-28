"use server"

import {
  panelUserService,
  quotaEnforcementService,
  type TeamUserErrorCode,
  teamUserErrorCodes,
  teamUserService,
  workspaceMemberService,
  workspaceService,
} from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import {
  canManageTeamUsers,
  type TeamUserAction,
  type WorkspaceMemberPermissions,
} from "@chatbotx.io/database/partials"
import { hashPassword } from "better-auth/crypto"
import { revalidatePath } from "next/cache"
import {
  workspaceIdAndIdRequestParams,
  workspaceIdrequestParams,
} from "@/features/common/schema"
import { normalizeContactsPermissions } from "@/features/workspace-members/helpers"
import { getCurrentUserAndTargetWorkspace } from "@/lib/auth/utils"
import {
  workspaceActionClient,
  workspaceActionClientAllowExpired,
} from "@/lib/safe-action"
import { canManageTarget, isWithinGrantable } from "../lib/grants"
import {
  createTeamUserRequest,
  setTeamUserActiveRequest,
  updateTeamUserRequest,
} from "../schema"

type TeamUserActionError = TeamUserErrorCode | "notAllowed" | "limitReached"
type TeamUserActionResult = { error?: TeamUserActionError }

// Stored explicitly so a team user's Media Library rights never depend on the
// "missing flag means allowed" rule kept for older members.
function normalizePermissions(
  input: WorkspaceMemberPermissions,
): WorkspaceMemberPermissions {
  const permissions = normalizeContactsPermissions(input)
  return {
    ...permissions,
    mediaLibraryAdd: permissions.superAdmin || input.mediaLibraryAdd === true,
    mediaLibraryUpdate:
      permissions.superAdmin || input.mediaLibraryUpdate === true,
    mediaLibraryDelete:
      permissions.superAdmin || input.mediaLibraryDelete === true,
    createWorkspace: permissions.superAdmin || input.createWorkspace === true,
    syncHistory: permissions.superAdmin || input.syncHistory === true,
    teamUserCreate: permissions.superAdmin || input.teamUserCreate === true,
    teamUserUpdate: permissions.superAdmin || input.teamUserUpdate === true,
    reports: permissions.superAdmin || input.reports === true,
    // Never taken from the form — only `setTeamUserActiveAction` changes it.
    inactive: undefined,
  }
}

/**
 * The caller's own permissions in this workspace, or `null` when they may not
 * do `action` at all. A Super Admin always may; anyone else needs the
 * matching "Create users" / "Edit users" permission.
 */
async function resolveActorPermissions(
  workspaceId: string,
  action: TeamUserAction,
): Promise<WorkspaceMemberPermissions | null> {
  const current = await getCurrentUserAndTargetWorkspace(workspaceId)
  const permissions = current?.targetWorkspaceMember.permissions
  return permissions && canManageTeamUsers(permissions, action)
    ? permissions
    : null
}

/**
 * The caller's permissions when they may manage this particular member:
 * allowed to edit users at all, and the member holds nothing beyond what the
 * caller could grant (see `canManageTarget`).
 */
async function resolveActorForMember(
  workspaceId: string,
  memberId: string,
): Promise<WorkspaceMemberPermissions | null> {
  const actor = await resolveActorPermissions(workspaceId, "update")
  if (!actor) {
    return null
  }
  const target = await workspaceMemberService.findByIdOrFail({
    id: memberId,
    workspaceId,
  })
  return canManageTarget(actor, target.permissions) ? actor : null
}

// Expected refusals come back as a code the screen can translate; anything
// else keeps bubbling to the action client's error handling.
async function run(
  workspaceId: string,
  work: () => Promise<unknown>,
): Promise<TeamUserActionResult> {
  try {
    await work()
  } catch (error) {
    const code =
      error instanceof ChatbotXException
        ? teamUserErrorCodes.find((known) => known === error.code)
        : undefined
    if (!code) {
      throw error
    }
    return { error: code }
  }

  revalidatePath(`/space/${workspaceId}/settings/inbox-teams`)
  revalidatePath(`/space/${workspaceId}/team-users`)
  return {}
}

export const createTeamUserAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(createTeamUserRequest)
  .action(
    async ({
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<TeamUserActionResult> => {
      const actor = await resolveActorPermissions(workspaceId, "create")
      const permissions = normalizePermissions(parsedInput.permissions)
      if (!(actor && isWithinGrantable(actor, permissions))) {
        return { error: "notAllowed" }
      }

      const workspace = await workspaceService.findById({ id: workspaceId })
      const atLimit = await quotaEnforcementService.hasReachedLimit({
        userId: workspace.ownerId,
        metric: "teamMembers",
      })
      if (atLimit) {
        return { error: "limitReached" }
      }

      const passwordHash = await hashPassword(parsedInput.password)
      return await run(workspaceId, async () => {
        const { userId } = await teamUserService.create({
          workspaceId,
          name: parsedInput.name,
          email: parsedInput.email,
          passwordHash,
          permissions,
        })
        if (parsedInput.panelUserId) {
          await panelUserService.set({
            workspaceId,
            userId,
            panelUserId: Number(parsedInput.panelUserId),
          })
        }
      })
    },
  )

export const updateTeamUserAction = workspaceActionClient
  .bindArgsSchemas(workspaceIdAndIdRequestParams)
  .inputSchema(updateTeamUserRequest)
  .action(
    async ({
      ctx,
      parsedInput,
      bindArgsParsedInputs: [workspaceId, memberId],
    }): Promise<TeamUserActionResult> => {
      const actor = await resolveActorForMember(workspaceId, memberId)
      const permissions = normalizePermissions(parsedInput.permissions)
      if (!(actor && isWithinGrantable(actor, permissions))) {
        return { error: "notAllowed" }
      }

      const passwordHash = parsedInput.password
        ? await hashPassword(parsedInput.password)
        : undefined
      return await run(workspaceId, async () => {
        await teamUserService.update({
          workspaceId,
          memberId,
          actorUserId: ctx.user.id,
          name: parsedInput.name,
          permissions,
          passwordHash,
        })
        if (parsedInput.panelUserId === undefined) {
          return
        }
        const member = await workspaceMemberService.findByIdOrFail({
          id: memberId,
          workspaceId,
        })
        await panelUserService.set({
          workspaceId,
          userId: member.userId,
          panelUserId: parsedInput.panelUserId
            ? Number(parsedInput.panelUserId)
            : null,
        })
      })
    },
  )

// Switching someone off must stay available on an expired trial
// (invariant 14); switching back on rides the same action.
export const setTeamUserActiveAction = workspaceActionClientAllowExpired
  .bindArgsSchemas(workspaceIdrequestParams)
  .inputSchema(setTeamUserActiveRequest)
  .action(
    async ({
      ctx,
      parsedInput,
      bindArgsParsedInputs: [workspaceId],
    }): Promise<TeamUserActionResult> => {
      const { memberId } = parsedInput
      if (!(await resolveActorForMember(workspaceId, memberId))) {
        return { error: "notAllowed" }
      }
      return await run(workspaceId, () =>
        teamUserService.setActive({
          workspaceId,
          memberId,
          actorUserId: ctx.user.id,
          active: parsedInput.active,
        }),
      )
    },
  )
