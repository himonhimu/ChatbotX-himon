"use client"

import type { PlatformLoginRow } from "@chatbotx.io/business"
import { InputField } from "@chatbotx.io/ui/components/form/input-field"
import { Badge } from "@chatbotx.io/ui/components/ui/badge"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@chatbotx.io/ui/components/ui/dialog"
import { Form } from "@chatbotx.io/ui/components/ui/form"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@chatbotx.io/ui/components/ui/table"
import { zodResolver } from "@hookform/resolvers/zod"
import {
  EyeIcon,
  EyeOffIcon,
  KeyRoundIcon,
  Loader2Icon,
  SparklesIcon,
} from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useMemo, useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import {
  generateTeamUserPassword,
  TEAM_USER_PASSWORD_MAX,
} from "@/features/team-users/schema"
import { setUserPasswordAction } from "../actions/set-user-password.action"
import { type SetUserPasswordRequest, setUserPasswordRequest } from "../schema"

type AdminUsersPanelProps = {
  users: PlatformLoginRow[]
  currentUserId: string
}

export function AdminUsersPanel({
  users,
  currentUserId,
}: AdminUsersPanelProps) {
  const t = useTranslations()
  const format = useFormatter()
  const [search, setSearch] = useState("")
  const [target, setTarget] = useState<PlatformLoginRow | null>(null)

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase()
    if (!needle) {
      return users
    }
    return users.filter(
      (user) =>
        user.email.toLowerCase().includes(needle) ||
        (user.name ?? "").toLowerCase().includes(needle),
    )
  }, [search, users])

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <h3 className="font-bold text-lg sm:text-xl">
          {t("adminUsers.title")}
        </h3>
        <p className="text-muted-foreground text-sm">
          {t("adminUsers.description")}
        </p>
      </div>

      <Input
        aria-label={t("adminUsers.search")}
        className="max-w-sm"
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t("adminUsers.search")}
        value={search}
      />

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("teamUsers.columns.user")}</TableHead>
            <TableHead>{t("adminUsers.workspaces")}</TableHead>
            <TableHead>{t("adminUsers.created")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {visible.map((user) => (
            <TableRow key={user.userId}>
              <TableCell>
                <div className="flex flex-wrap items-center gap-2 font-medium">
                  {user.name || user.email}
                  {user.userId === currentUserId && (
                    <Badge variant="outline">{t("teamUsers.you")}</Badge>
                  )}
                </div>
                <p className="text-muted-foreground text-xs">{user.email}</p>
              </TableCell>
              <TableCell>{user.workspaceCount}</TableCell>
              <TableCell>
                {format.dateTime(new Date(user.createdAt), {
                  dateStyle: "medium",
                })}
              </TableCell>
              <TableCell className="text-end">
                <Button
                  onClick={() => setTarget(user)}
                  size="sm"
                  variant="outline"
                >
                  <KeyRoundIcon className="size-4" />
                  {t("adminUsers.setPassword")}
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {visible.length === 0 && (
            <TableRow>
              <TableCell
                className="text-center text-muted-foreground"
                colSpan={4}
              >
                {t("adminUsers.empty")}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <Dialog onOpenChange={(open) => !open && setTarget(null)} open={!!target}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("adminUsers.setPassword")}</DialogTitle>
            <DialogDescription>
              {t("adminUsers.setPasswordHint", {
                name: target?.name || target?.email || "",
              })}
            </DialogDescription>
          </DialogHeader>
          {target && (
            <SetPasswordForm
              key={target.userId}
              onDone={() => setTarget(null)}
              userId={target.userId}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}

function SetPasswordForm({
  userId,
  onDone,
}: {
  userId: string
  onDone: () => void
}) {
  const t = useTranslations()
  const [showPassword, setShowPassword] = useState(false)
  const form = useForm<SetUserPasswordRequest>({
    resolver: zodResolver(setUserPasswordRequest),
    mode: "onChange",
    defaultValues: { password: "" },
  })

  const save = useAction(setUserPasswordAction.bind(null, userId), {
    onSuccess: () => {
      toast.success(t("auth.passwordChangeSuccess"))
      onDone()
    },
    onError: () => toast.error(t("teamUsers.errors.failed")),
  })

  const generate = () => {
    form.setValue("password", generateTeamUserPassword(), {
      shouldDirty: true,
      shouldValidate: true,
    })
    setShowPassword(true)
  }
  const PasswordToggleIcon = showPassword ? EyeOffIcon : EyeIcon

  return (
    <Form {...form}>
      <form
        className="space-y-4"
        onSubmit={form.handleSubmit((values) => save.execute(values))}
      >
        <InputField
          autoComplete="new-password"
          description={t("adminUsers.passwordHint")}
          label={t("teamUsers.newPassword")}
          maxLength={TEAM_USER_PASSWORD_MAX}
          name="password"
          required
          type={showPassword ? "text" : "password"}
        />
        <div className="flex flex-wrap gap-2">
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
          <Button onClick={generate} size="sm" type="button" variant="outline">
            <SparklesIcon className="size-4" />
            {t("teamUsers.generate")}
          </Button>
        </div>
        <div className="flex items-center justify-end gap-2">
          <Button onClick={onDone} size="sm" type="button" variant="ghost">
            {t("actions.cancel")}
          </Button>
          <Button
            disabled={!form.formState.isValid || save.isPending}
            size="sm"
            type="submit"
          >
            {save.isPending && <Loader2Icon className="size-4 animate-spin" />}
            {t("actions.save")}
          </Button>
        </div>
      </form>
    </Form>
  )
}
