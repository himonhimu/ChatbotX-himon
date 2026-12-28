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

const SWITCH_ROW = "flex flex-row-reverse items-center justify-end gap-2"

const OPTIONAL_PERMISSIONS = [
  "analytics",
  "flows",
  "contacts",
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

  return (
    <Form {...form}>
      <form className="space-y-5" onSubmit={form.handleSubmit(onSubmit)}>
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
          <div className="grid gap-2">
            <Label>{t("teamUsers.email")}</Label>
            <p className="text-muted-foreground text-sm">{email}</p>
          </div>
        )}

        <div className="flex items-end gap-2">
          <InputField
            autoComplete="new-password"
            description={passwordHint}
            disabled={!passwordManaged}
            formItemClassName="flex-1"
            label={
              isCreate ? t("teamUsers.password") : t("teamUsers.newPassword")
            }
            maxLength={TEAM_USER_PASSWORD_MAX}
            name="password"
            required={isCreate}
            type={showPassword ? "text" : "password"}
          />
        </div>
        {passwordManaged && (
          <div className="-mt-2 flex flex-wrap gap-2">
            <Button
              onClick={() => setShowPassword((value) => !value)}
              size="sm"
              type="button"
              variant="outline"
            >
              <PasswordToggleIcon className="size-4" />
              {showPassword
                ? t("teamUsers.hidePassword")
                : t("teamUsers.showPassword")}
            </Button>
            <Button
              onClick={generate}
              size="sm"
              type="button"
              variant="outline"
            >
              <SparklesIcon className="size-4" />
              {t("teamUsers.generate")}
            </Button>
          </div>
        )}

        <div className="space-y-3">
          <Label>{t("fields.permissions.label")}</Label>
          {canGrantPermission(actorPermissions, "superAdmin") && (
            <SwitchField
              formItemClassName={SWITCH_ROW}
              label={t("fields.permissions.superAdmin")}
              name="permissions.superAdmin"
              required
            />
          )}
          {!isSuperAdmin &&
            OPTIONAL_PERMISSIONS.filter((permission) =>
              canGrantPermission(actorPermissions, permission),
            ).map((permission) => (
              <div className="space-y-3" key={permission}>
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

        <div className="flex items-center justify-end gap-2">
          <Button onClick={onCancel} size="sm" type="button" variant="ghost">
            {t("actions.cancel")}
          </Button>
          <Button
            disabled={!form.formState.isValid || isPending}
            size="sm"
            type="submit"
          >
            {isPending && <Loader2Icon className="size-4 animate-spin" />}
            {t("actions.save")}
          </Button>
        </div>
      </form>
    </Form>
  )
}
