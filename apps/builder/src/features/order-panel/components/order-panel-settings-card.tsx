"use client"

import type { OrderPanelSettings } from "@chatbotx.io/business"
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
import { Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useId, useState } from "react"
import { toast } from "sonner"
import { saveOrderPanelSettingsAction } from "../actions/order-panel.actions"

type OrderPanelSettingsCardProps = {
  workspaceId: string
  settings: OrderPanelSettings | null
}

export function OrderPanelSettingsCard({
  workspaceId,
  settings,
}: OrderPanelSettingsCardProps) {
  const t = useTranslations("orderPanel")
  const tActions = useTranslations("actions")
  const ids = { apiUrl: useId(), dbName: useId() }
  const [apiUrl, setApiUrl] = useState(settings?.apiUrl ?? "")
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
            save.execute({ apiUrl, dbName })
          }}
        >
          <div className="flex flex-col gap-2">
            <Label htmlFor={ids.apiUrl}>{t("apiUrl")}</Label>
            <Input
              dir="ltr"
              id={ids.apiUrl}
              inputMode="url"
              maxLength={500}
              onChange={(event) => setApiUrl(event.target.value)}
              placeholder="https://api.example.com/website-sales/get-orders-filter"
              value={apiUrl}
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
