"use client"

import type { TeamUserRow } from "@chatbotx.io/business"
import {
  canUseMediaLibrary,
  type WorkspaceMemberPermissions,
} from "@chatbotx.io/database/partials"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chatbotx.io/ui/components/ui/dialog"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@chatbotx.io/ui/components/ui/select"
import { Switch } from "@chatbotx.io/ui/components/ui/switch"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@chatbotx.io/ui/components/ui/table"
import { CopyIcon, PencilIcon, PlusIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { LiveDot } from "@/components/live-dot"
import {
  createTeamUserAction,
  setTeamUserActiveAction,
  updateTeamUserAction,
} from "../actions/team-user.actions"
import {
  canGrantPermission,
  canManageTarget,
  type TeamUserPermissionKey,
} from "../lib/grants"
import { sortTeamUsers, TEAM_USER_SORTS, type TeamUserSort } from "../lib/sort"
import {
  type CreateTeamUserRequest,
  DEFAULT_TEAM_USER_PERMISSIONS,
  type UpdateTeamUserRequest,
} from "../schema"
import { TeamUserForm } from "./team-user-form"

const LISTED_PERMISSIONS = [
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
  "reports",
  "teamUserCreate",
  "teamUserUpdate",
] as const

// How often the list re-reads who is working, while the tab is in view.
const LIVE_REFRESH_MS = 30_000

const TEAM_USER_ERRORS = [
  "emailInUse",
  "passwordNotManaged",
  "ownerLocked",
  "selfLocked",
  "notAllowed",
  "limitReached",
] as const

const MEDIA_ACTION = {
  mediaLibraryAdd: "add",
  mediaLibraryUpdate: "update",
  mediaLibraryDelete: "delete",
} as const

function isGranted(
  permissions: TeamUserRow["permissions"],
  permission: (typeof LISTED_PERMISSIONS)[number],
): boolean {
  if (permission in MEDIA_ACTION) {
    return canUseMediaLibrary(
      permissions,
      MEDIA_ACTION[permission as keyof typeof MEDIA_ACTION],
    )
  }
  // Like the Media Library flags, a missing value means "allowed".
  if (permission === "createWorkspace" || permission === "syncHistory") {
    return permissions[permission] !== false
  }
  return permissions[permission] === true
}

type TeamUsersPanelProps = {
  workspaceId: string
  users: TeamUserRow[]
  currentUserId: string
  // Users who sent a message in the last couple of minutes.
  liveUserIds: string[]
  // Each person's user id in the order panel, by their user id here.
  panelUserIds: Record<string, number>
  // What the person looking may do; without either they see the list only.
  canCreate: boolean
  canUpdate: boolean
  // Their own permissions: decide which rows they may manage and which
  // switches the form shows.
  actorPermissions: WorkspaceMemberPermissions
  atLimit: boolean
}

type CreatedLogin = { name: string; email: string; password: string }

export function TeamUsersPanel({
  workspaceId,
  users,
  currentUserId,
  liveUserIds,
  panelUserIds,
  canCreate,
  canUpdate,
  actorPermissions,
  atLimit,
}: TeamUsersPanelProps) {
  const t = useTranslations()
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<CreatedLogin | null>(null)
  const [editing, setEditing] = useState<TeamUserRow | null>(null)
  // The row whose Active switch was just flipped, until the server answers.
  const [toggling, setToggling] = useState<string | null>(null)
  const [sort, setSort] = useState<TeamUserSort>("default")
  const router = useRouter()

  const live = useMemo(() => new Set(liveUserIds), [liveUserIds])
  const sortedUsers = useMemo(
    () => sortTeamUsers(users, sort, live),
    [users, sort, live],
  )

  // Keep the "working now" dots current without a manual reload.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        router.refresh()
      }
    }, LIVE_REFRESH_MS)
    return () => clearInterval(timer)
  }, [router])

  const fail = (code?: string) => {
    const known = TEAM_USER_ERRORS.find((value) => value === code)
    toast.error(t(`teamUsers.errors.${known ?? "failed"}`))
  }

  const create = useAction(createTeamUserAction.bind(null, workspaceId), {
    onSuccess: ({ data, input }) => {
      if (data?.error) {
        fail(data.error)
        return
      }
      setCreating(false)
      setCreated({
        name: input.name,
        email: input.email.trim().toLowerCase(),
        password: input.password,
      })
    },
    onError: () => fail(),
  })

  const update = useAction(
    updateTeamUserAction.bind(null, workspaceId, editing?.memberId ?? ""),
    {
      onSuccess: ({ data }) => {
        if (data?.error) {
          fail(data.error)
          return
        }
        setEditing(null)
        toast.success(t("teamUsers.updated"))
      },
      onError: () => fail(),
    },
  )

  const setActive = useAction(setTeamUserActiveAction.bind(null, workspaceId), {
    onSuccess: ({ data, input }) => {
      if (data?.error) {
        fail(data.error)
        return
      }
      toast.success(
        t(input.active ? "teamUsers.activated" : "teamUsers.deactivated"),
      )
    },
    onError: () => fail(),
    onSettled: () => setToggling(null),
  })

  // Start a new user from the defaults, minus anything the person creating
  // them may not grant (those switches are hidden, so they must start off).
  const defaultPermissions = Object.fromEntries(
    Object.entries(DEFAULT_TEAM_USER_PERMISSIONS).map(([key, value]) => [
      key,
      value &&
        canGrantPermission(actorPermissions, key as TeamUserPermissionKey),
    ]),
  ) as typeof DEFAULT_TEAM_USER_PERMISSIONS

  const copyLogin = async (login: CreatedLogin) => {
    await navigator.clipboard.writeText(
      t("teamUsers.loginDetails", {
        url: `${window.location.origin}/auth/sign-in`,
        email: login.email,
        password: login.password,
      }),
    )
    toast.success(t("teamUsers.loginCopied"))
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="space-y-1.5">
          <CardTitle className="font-bold text-xl">
            {t("teamUsers.title")}
          </CardTitle>
          <CardDescription>{t("teamUsers.description")}</CardDescription>
        </div>
        {canCreate && (
          <Button disabled={atLimit} onClick={() => setCreating(true)}>
            <PlusIcon className="size-4" />
            {t("teamUsers.create")}
          </Button>
        )}
      </CardHeader>

      <CardContent className="space-y-3">
        {canCreate && atLimit && (
          <p className="text-muted-foreground text-sm">
            {t("teamUsers.limitReached")}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="flex items-center gap-2 text-muted-foreground text-sm">
            <LiveDot label={t("teamUsers.workingNow")} />
            {t("teamUsers.workingNowCount", { count: live.size })}
          </p>
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground text-sm">
              {t("teamUsers.sort.label")}
            </span>
            <Select
              items={TEAM_USER_SORTS.map((option) => ({
                value: option,
                label: t(`teamUsers.sort.${option}`),
              }))}
              onValueChange={(value) => setSort(value as TeamUserSort)}
              value={sort}
            >
              <SelectTrigger
                aria-label={t("teamUsers.sort.label")}
                className="w-48"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {TEAM_USER_SORTS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {t(`teamUsers.sort.${option}`)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("teamUsers.columns.user")}</TableHead>
              <TableHead>{t("teamUsers.columns.permissions")}</TableHead>
              <TableHead>{t("teamUsers.columns.status")}</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {sortedUsers.map((user) => {
              const isOwner = user.role === "owner"
              // Nobody manages the owner or themselves from this list, and a
              // non-Super-Admin only manages people within their own reach.
              const manageable =
                canUpdate &&
                !isOwner &&
                user.userId !== currentUserId &&
                canManageTarget(actorPermissions, user.permissions)
              return (
                <TableRow key={user.memberId}>
                  <TableCell>
                    <div className="flex flex-wrap items-center gap-2 font-medium">
                      {live.has(user.userId) && (
                        <LiveDot label={t("teamUsers.workingNow")} />
                      )}
                      {user.name || user.email}
                      {isOwner && (
                        <Badge variant="secondary">
                          {t("teamUsers.owner")}
                        </Badge>
                      )}
                      {user.userId === currentUserId && (
                        <Badge variant="outline">{t("teamUsers.you")}</Badge>
                      )}
                    </div>
                    <p className="text-muted-foreground text-xs">
                      {user.email}
                      {panelUserIds[user.userId] &&
                        ` · ${t("teamUsers.panelUserIdValue", {
                          id: panelUserIds[user.userId],
                        })}`}
                    </p>
                  </TableCell>
                  <TableCell>
                    <div className="flex max-w-md flex-wrap gap-1 whitespace-normal">
                      {user.permissions.superAdmin ? (
                        <Badge>{t("teamUsers.fullAccess")}</Badge>
                      ) : (
                        LISTED_PERMISSIONS.filter((permission) =>
                          isGranted(user.permissions, permission),
                        ).map((permission) => (
                          <Badge key={permission} variant="secondary">
                            {t(`fields.permissions.${permission}`)}
                          </Badge>
                        ))
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {manageable && (
                        <Switch
                          aria-label={t("teamUsers.active")}
                          checked={user.active}
                          disabled={toggling === user.memberId}
                          onCheckedChange={(active) => {
                            setToggling(user.memberId)
                            setActive.execute({
                              memberId: user.memberId,
                              active,
                            })
                          }}
                        />
                      )}
                      <Badge variant={user.active ? "secondary" : "outline"}>
                        {user.active
                          ? t("teamUsers.active")
                          : t("teamUsers.inactive")}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell className="text-end">
                    {manageable && (
                      <Button
                        aria-label={t("teamUsers.edit")}
                        onClick={() => setEditing(user)}
                        size="icon"
                        title={t("teamUsers.edit")}
                        variant="ghost"
                      >
                        <PencilIcon className="size-4" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </CardContent>

      {/* Create */}
      <Dialog onOpenChange={setCreating} open={creating}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("teamUsers.create")}</DialogTitle>
            <DialogDescription>{t("teamUsers.description")}</DialogDescription>
          </DialogHeader>
          {creating && (
            <TeamUserForm
              actorPermissions={actorPermissions}
              defaultValues={{
                name: "",
                panelUserId: "",
                email: "",
                password: "",
                permissions: defaultPermissions,
              }}
              isPending={create.isPending}
              mode="create"
              onCancel={() => setCreating(false)}
              onSubmit={(values) =>
                create.execute(values as CreateTeamUserRequest)
              }
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Login details, shown once after creating */}
      <Dialog
        onOpenChange={(open) => !open && setCreated(null)}
        open={!!created}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("teamUsers.createdTitle")}</DialogTitle>
            <DialogDescription>
              {t("teamUsers.createdHint", { name: created?.name ?? "" })}
            </DialogDescription>
          </DialogHeader>
          {created && (
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-md border bg-muted/40 p-3 text-sm">
              <dt className="text-muted-foreground">{t("teamUsers.email")}</dt>
              <dd className="break-all font-medium">{created.email}</dd>
              <dt className="text-muted-foreground">
                {t("teamUsers.password")}
              </dt>
              <dd className="break-all font-medium font-mono">
                {created.password}
              </dd>
            </dl>
          )}
          <DialogFooter>
            <Button onClick={() => setCreated(null)} variant="ghost">
              {t("actions.ok")}
            </Button>
            <Button onClick={() => created && copyLogin(created)}>
              <CopyIcon className="size-4" />
              {t("teamUsers.copyLogin")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Edit */}
      <Dialog
        onOpenChange={(open) => !open && setEditing(null)}
        open={!!editing}
      >
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{t("teamUsers.edit")}</DialogTitle>
            <DialogDescription />
          </DialogHeader>
          {editing && (
            <TeamUserForm
              actorPermissions={actorPermissions}
              defaultValues={{
                name: editing.name ?? "",
                panelUserId: panelUserIds[editing.userId]
                  ? String(panelUserIds[editing.userId])
                  : "",
                password: "",
                permissions: {
                  ...editing.permissions,
                  // Older members have no Media Library flags: show what
                  // they can actually do today.
                  mediaLibraryAdd: canUseMediaLibrary(
                    editing.permissions,
                    "add",
                  ),
                  mediaLibraryUpdate: canUseMediaLibrary(
                    editing.permissions,
                    "update",
                  ),
                  mediaLibraryDelete: canUseMediaLibrary(
                    editing.permissions,
                    "delete",
                  ),
                  createWorkspace:
                    editing.permissions.createWorkspace !== false,
                  syncHistory: editing.permissions.syncHistory !== false,
                },
              }}
              email={editing.email}
              isPending={update.isPending}
              key={editing.memberId}
              mode="edit"
              onCancel={() => setEditing(null)}
              onSubmit={(values) =>
                update.execute(values as UpdateTeamUserRequest)
              }
              passwordManaged={editing.passwordManaged}
            />
          )}
        </DialogContent>
      </Dialog>
    </Card>
  )
}
