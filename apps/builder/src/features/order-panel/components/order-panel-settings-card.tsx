"use client"

import type { OrderPanelSettings } from "@chatbotx.io/business"
import {
  PANEL_ENDPOINT_DEFAULTS,
  PANEL_ENDPOINT_KEYS,
  type PanelEndpoints,
} from "@chatbotx.io/business/order-panel-catalog"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import { Switch } from "@chatbotx.io/ui/components/ui/switch"
import { Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useId, useState } from "react"
import { toast } from "sonner"
import { saveOrderPanelSettingsAction } from "../actions/order-panel.actions"

type OrderPanelSettingsCardProps = {
  workspaceId: string
  settings: OrderPanelSettings | null
  // Panel user id per team member's user id, as saved.
  panelUserIds: Record<string, number>
  // The workspace's team members, to give each their panel user id.
  users: { userId: string; name: string }[]
}

const NON_DIGIT_RE = /\D/g

export function OrderPanelSettingsCard({
  workspaceId,
  settings,
  panelUserIds,
  users,
}: OrderPanelSettingsCardProps) {
  const t = useTranslations("orderPanel")
  const tActions = useTranslations("actions")
  const ids = {
    baseUrl: useId(),
    endpoints: useId(),
    dbName: useId(),
    sendSms: useId(),
    alphaSms: useId(),
    users: useId(),
  }
  const [sendSms, setSendSms] = useState(settings?.sendSms === true)
  const [alphaSms, setAlphaSms] = useState(settings?.alphaSms === true)
  const [panelUsers, setPanelUsers] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      Object.entries(panelUserIds).map(([userId, id]) => [userId, String(id)]),
    ),
  )
  const [baseUrl, setBaseUrl] = useState(settings?.baseUrl ?? "")
  const [endpoints, setEndpoints] = useState<PanelEndpoints>(
    settings?.endpoints ?? {},
  )
  const [dbName, setDbName] = useState(settings?.dbName ?? "")

  const save = useAction(saveOrderPanelSettingsAction.bind(null, workspaceId), {
    onSuccess: ({ data }) => {
      if (data?.error === "invalid") {
        toast.error(t("invalid"))
        return
      }
      if (data?.error) {
        toast.error(t("saveFailed"))
        return
      }
      toast.success(t("saved"))
    },
    onError: () => toast.error(t("saveFailed")),
  })

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault()
            save.execute({
              baseUrl,
              endpoints,
              dbName,
              sendSms,
              alphaSms: sendSms && alphaSms,
              panelUserIds: Object.fromEntries(
                Object.entries(panelUsers)
                  .map(([userId, id]) => [userId, Number(id)] as const)
                  .filter(([, id]) => Number.isInteger(id) && id > 0),
              ),
            })
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <Label htmlFor={ids.baseUrl}>{t("baseUrl")}</Label>
              <Input
                dir="ltr"
                id={ids.baseUrl}
                inputMode="url"
                maxLength={300}
                onChange={(event) => setBaseUrl(event.target.value)}
                placeholder="https://api.example.com"
                value={baseUrl}
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label htmlFor={ids.dbName}>{t("dbName")}</Label>
              <Input
                dir="ltr"
                id={ids.dbName}
                maxLength={64}
                onChange={(event) => setDbName(event.target.value)}
                placeholder="db_name"
                value={dbName}
              />
            </div>
          </div>
          <div className="flex flex-col gap-3 border-t pt-4">
            <div>
              <p className="font-medium text-sm">{t("endpointsTitle")}</p>
              <p className="text-muted-foreground text-xs">
                {t("endpointsHint")}
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {PANEL_ENDPOINT_KEYS.map((key) => (
                <div className="flex flex-col gap-1.5" key={key}>
                  <Label htmlFor={`${ids.endpoints}-${key}`}>
                    {t(`endpoints.${key}`)}
                  </Label>
                  <Input
                    dir="ltr"
                    id={`${ids.endpoints}-${key}`}
                    maxLength={200}
                    onChange={(event) =>
                      setEndpoints((current) => ({
                        ...current,
                        [key]: event.target.value,
                      }))
                    }
                    placeholder={PANEL_ENDPOINT_DEFAULTS[key]}
                    value={endpoints[key] ?? ""}
                  />
                </div>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-3 border-t pt-4">
            <p className="font-medium text-sm">{t("placing")}</p>
            <div className="flex items-start gap-3">
              <Switch
                checked={sendSms}
                id={ids.sendSms}
                onCheckedChange={setSendSms}
              />
              <div className="flex flex-col gap-0.5">
                <Label htmlFor={ids.sendSms}>{t("sendSms")}</Label>
                <p className="text-muted-foreground text-xs">
                  {t("sendSmsHint")}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Switch
                checked={sendSms && alphaSms}
                disabled={!sendSms}
                id={ids.alphaSms}
                onCheckedChange={setAlphaSms}
              />
              <Label htmlFor={ids.alphaSms}>{t("alphaSms")}</Label>
            </div>
          </div>
          {users.length > 0 && (
            <div className="flex flex-col gap-2 border-t pt-4">
              <p className="font-medium text-sm">{t("panelUsers")}</p>
              <p className="text-muted-foreground text-xs">
                {t("panelUsersHint")}
              </p>
              <ul className="flex flex-col gap-2">
                {users.map((user) => (
                  <li
                    className="flex flex-wrap items-center justify-between gap-2"
                    key={user.userId}
                  >
                    <Label
                      className="min-w-0 flex-1 truncate font-normal"
                      htmlFor={`${ids.users}-${user.userId}`}
                    >
                      {user.name}
                    </Label>
                    <Input
                      className="w-32"
                      dir="ltr"
                      id={`${ids.users}-${user.userId}`}
                      inputMode="numeric"
                      maxLength={9}
                      onChange={(event) =>
                        setPanelUsers((current) => ({
                          ...current,
                          [user.userId]: event.target.value.replace(
                            NON_DIGIT_RE,
                            "",
                          ),
                        }))
                      }
                      placeholder={t("panelUserId")}
                      value={panelUsers[user.userId] ?? ""}
                    />
                  </li>
                ))}
              </ul>
            </div>
          )}
          <div>
            <Button disabled={save.isPending} size="sm" type="submit">
              {save.isPending && (
                <Loader2Icon
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              )}
              {tActions("save")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  )
}
