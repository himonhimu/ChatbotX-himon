"use client"

import type { WorkspaceMemberPermissions } from "@chatbotx.io/database/partials"
import { InputField } from "@chatbotx.io/ui/components/form/input-field"
import { SwitchField } from "@chatbotx.io/ui/components/form/switch-field"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import { Form } from "@chatbotx.io/ui/components/ui/form"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import { zodResolver } from "@hookform/resolvers/zod"
import { EyeIcon, EyeOffIcon, Loader2Icon, SparklesIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { type UseFormReturn, useForm } from "react-hook-form"
import { useWorkspaceMemberPermissionsCoupling } from "@/features/workspace-members/hooks/use-permissions-coupling"
import type { InviteWorkspaceMemberRequest } from "@/features/workspace-members/schema/mutation"
import { canGrantPermission } from "../lib/grants"
import {
  type CreateTeamUserRequest,
  createTeamUserRequest,
  generateTeamUserPassword,
  TEAM_USER_PASSWORD_MAX,
  type UpdateTeamUserRequest,
  updateTeamUserRequest,
} from "../schema"

// Label on the left, switch on the right, across the whole row.
const SWITCH_ROW =
  "flex flex-row items-center justify-between gap-3 space-y-0 py-1.5"

type OptionalPermission =
  | "analytics"
  | "flows"
  | "contacts"
  | "emailAndPhone"
  | "broadcast"
  | "ecommerce"
  | "mediaLibraryAdd"
  | "mediaLibraryUpdate"
  | "mediaLibraryDelete"
  | "createWorkspace"
  | "syncHistory"
  | "reports"
  | "teamUserCreate"
  | "teamUserUpdate"

// The switches, grouped by what they give access to.
const PERMISSION_GROUPS: readonly {
  key: "inbox" | "automation" | "media" | "reports" | "admin"
  permissions: readonly OptionalPermission[]
}[] = [
  { key: "inbox", permissions: ["contacts", "emailAndPhone", "syncHistory"] },
  { key: "automation", permissions: ["flows", "broadcast", "ecommerce"] },
  {
    key: "media",
    permissions: [
      "mediaLibraryAdd",
      "mediaLibraryUpdate",
      "mediaLibraryDelete",
    ],
  },
  { key: "reports", permissions: ["analytics", "reports"] },
  {
    key: "admin",
    permissions: ["teamUserCreate", "teamUserUpdate", "createWorkspace"],
  },
]

const SECTION_TITLE =
  "font-semibold text-muted-foreground text-xs uppercase tracking-wide"

type TeamUserFormValues = CreateTeamUserRequest | UpdateTeamUserRequest

type TeamUserFormProps = {
  mode: "create" | "edit"
  defaultValues: TeamUserFormValues
  // The person filling the form: only switches they may grant are shown.
  actorPermissions: WorkspaceMemberPermissions
  // Edit only: the email is shown but can never be changed.
  email?: string
  // Edit only: false when the password is not ours to set.
  passwordManaged?: boolean
  isPending: boolean
  onCancel: () => void
  onSubmit: (values: TeamUserFormValues) => void
}

export function TeamUserForm({
  mode,
  defaultValues,
  actorPermissions,
  email,
  passwordManaged = true,
  isPending,
  onCancel,
  onSubmit,
}: TeamUserFormProps) {
  const t = useTranslations()
  const [showPassword, setShowPassword] = useState(false)
  const isCreate = mode === "create"

  const form = useForm<TeamUserFormValues>({
    resolver: zodResolver(
      isCreate ? createTeamUserRequest : updateTeamUserRequest,
    ),
    mode: "onChange",
    defaultValues,
  })

  // The permission switches follow the same rules as the members screen.
  const { isSuperAdmin, contactsEnabled } =
    useWorkspaceMemberPermissionsCoupling(
      form as unknown as UseFormReturn<InviteWorkspaceMemberRequest>,
    )

  const generate = () => {
    form.setValue("password", generateTeamUserPassword(), {
      shouldDirty: true,
      shouldValidate: true,
    })
    setShowPassword(true)
  }

  let passwordHint = t("teamUsers.newPasswordHint")
  if (isCreate) {
    passwordHint = t("teamUsers.passwordHint")
  } else if (!passwordManaged) {
    passwordHint = t("teamUsers.passwordLockedHint")
  }
  const PasswordToggleIcon = showPassword ? EyeOffIcon : EyeIcon

  const groups = PERMISSION_GROUPS.map((group) => ({
    key: group.key,
    permissions: group.permissions.filter((permission) =>
      canGrantPermission(actorPermissions, permission),
    ),
  })).filter((group) => group.permissions.length > 0)

  return (
    <Form {...form}>
      <form className="space-y-6" onSubmit={form.handleSubmit(onSubmit)}>
        {/* Account */}
        <section className="space-y-4">
          <h3 className={SECTION_TITLE}>{t("teamUsers.sections.account")}</h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <InputField
              autoComplete="off"
              disabled={!(isCreate || passwordManaged)}
              label={t("teamUsers.name")}
              name="name"
              required
            />
            {isCreate ? (
              <InputField
                autoComplete="off"
                label={t("teamUsers.email")}
                name="email"
                required
                type="email"
              />
            ) : (
              <div className="grid content-start gap-2">
                <Label>{t("teamUsers.email")}</Label>
                <p className="flex h-9 items-center truncate rounded-md border bg-muted/50 px-3 text-muted-foreground text-sm">
                  {email}
                </p>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex items-end gap-2">
              <InputField
                autoComplete="new-password"
                disabled={!passwordManaged}
                formItemClassName="min-w-0 flex-1"
                label={
                  isCreate
                    ? t("teamUsers.password")
                    : t("teamUsers.newPassword")
                }
                maxLength={TEAM_USER_PASSWORD_MAX}
                name="password"
                required={isCreate}
                type={showPassword ? "text" : "password"}
              />
              {passwordManaged && (
                <>
                  <Button
                    aria-label={
                      showPassword
                        ? t("teamUsers.hidePassword")
                        : t("teamUsers.showPassword")
                    }
                    className="shrink-0"
                    onClick={() => setShowPassword((value) => !value)}
                    size="icon"
                    title={
                      showPassword
                        ? t("teamUsers.hidePassword")
                        : t("teamUsers.showPassword")
                    }
                    type="button"
                    variant="outline"
                  >
                    <PasswordToggleIcon className="size-4" />
                  </Button>
                  <Button
                    className="shrink-0"
                    onClick={generate}
                    type="button"
                    variant="outline"
                  >
                    <SparklesIcon className="size-4" />
                    {t("teamUsers.generate")}
                  </Button>
                </>
              )}
            </div>
            <p className="text-muted-foreground text-xs">{passwordHint}</p>
          </div>
        </section>

        {/* Order panel */}
        <section className="space-y-4 border-t pt-5">
          <h3 className={SECTION_TITLE}>
            {t("teamUsers.sections.orderPanel")}
          </h3>
          <div className="grid items-start gap-x-4 gap-y-2 sm:grid-cols-2">
            <InputField
              autoComplete="off"
              inputMode="numeric"
              label={t("teamUsers.panelUserId")}
              maxLength={9}
              name="panelUserId"
            />
            <p className="text-muted-foreground text-xs sm:pt-7">
              {t("teamUsers.panelUserIdHint")}
            </p>
          </div>
        </section>

        {/* Permissions */}
        <section className="space-y-4 border-t pt-5">
          <h3 className={SECTION_TITLE}>{t("fields.permissions.label")}</h3>
          {canGrantPermission(actorPermissions, "superAdmin") && (
            <div className="rounded-lg border bg-muted/40 px-3 py-1.5">
              <SwitchField
                formItemClassName={SWITCH_ROW}
                label={t("fields.permissions.superAdmin")}
                name="permissions.superAdmin"
                required
              />
              <p className="pb-1.5 text-muted-foreground text-xs">
                {t("teamUsers.superAdminHint")}
              </p>
            </div>
          )}
          {!isSuperAdmin && (
            <div className="grid gap-3 sm:grid-cols-2">
              {groups.map((group) => (
                <div className="rounded-lg border px-3 py-2" key={group.key}>
                  <p className="pb-1 font-medium text-sm">
                    {t(`teamUsers.groups.${group.key}`)}
                  </p>
                  {group.permissions.map((permission) => (
                    <div key={permission}>
                      <SwitchField
                        formItemClassName={SWITCH_ROW}
                        label={t(`fields.permissions.${permission}`)}
                        name={`permissions.${permission}`}
                        required
                      />
                      {permission === "contacts" && !contactsEnabled && (
                        <SwitchField
                          formItemClassName={SWITCH_ROW}
                          label={t("fields.permissions.onlyAssignedContacts")}
                          name="permissions.onlyAssignedContacts"
                          required
                        />
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Always in view, however long the form is. */}
        <div className="sticky -bottom-4 -mx-4 -mb-4 flex items-center justify-end gap-2 rounded-b-xl border-t bg-popover px-4 py-3">
          <Button onClick={onCancel} type="button" variant="ghost">
            {t("actions.cancel")}
          </Button>
          <Button disabled={!form.formState.isValid || isPending} type="submit">
            {isPending && <Loader2Icon className="size-4 animate-spin" />}
            {t("actions.save")}
          </Button>
        </div>
      </form>
    </Form>
  )
}
