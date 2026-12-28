"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@chatbotx.io/ui/components/ui/dialog"
import { Input } from "@chatbotx.io/ui/components/ui/input"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import { HashIcon, Loader2Icon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useId, useState } from "react"
import { toast } from "sonner"
import { setPanelOrderNumberAction } from "../actions/order-panel.actions"
import type { SetPanelOrderNumberResult } from "../schema"

type OrderNumberButtonProps = {
  from: string
  to: string
  // Omitted on the platform admin report.
  workspaceId?: string
  messageId: string
  // The number entered earlier, when there is one.
  current?: number | null
}

const NON_DIGIT_RE = /\D/g

export function OrderNumberButton({
  from,
  to,
  workspaceId,
  messageId,
  current,
}: OrderNumberButtonProps) {
  const t = useTranslations("agentReports.orders.panel.manual")
  const tActions = useTranslations("actions")
  const router = useRouter()
  const inputId = useId()
  const [open, setOpen] = useState(false)
  const [orderNumber, setOrderNumber] = useState("")

  const save = useAction(setPanelOrderNumberAction, {
    onSuccess: ({ data }: { data?: SetPanelOrderNumberResult }) => {
      if (data?.error === "orderNotFound") {
        toast.error(t("notFound"))
        return
      }
      if (data?.error) {
        toast.error(t("failed"))
        return
      }
      toast.success(data?.removed ? t("removed") : t("saved"))
      setOpen(false)
      router.refresh()
    },
    onError: () => toast.error(t("failed")),
  })

  const submit = () => {
    if (!(orderNumber || current) || save.isPending) {
      return
    }
    save.execute({ from, to, workspaceId, messageId, orderNumber })
  }

  return (
    <>
      <Button
        className="h-6 px-1.5 text-xs"
        onClick={() => {
          setOrderNumber(current ? String(current) : "")
          setOpen(true)
        }}
        size="sm"
        type="button"
        variant="ghost"
      >
        <HashIcon aria-hidden="true" className="size-3" />
        {current ? t("change") : t("add")}
      </Button>

      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("dialogTitle")}</DialogTitle>
            <DialogDescription>{t("dialogDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={inputId}>{t("label")}</Label>
            <Input
              autoFocus
              dir="ltr"
              id={inputId}
              inputMode="numeric"
              maxLength={12}
              onChange={(event) =>
                setOrderNumber(event.target.value.replace(NON_DIGIT_RE, ""))
              }
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  submit()
                }
              }}
              value={orderNumber}
            />
          </div>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button
              onClick={() => setOpen(false)}
              size="sm"
              type="button"
              variant="ghost"
            >
              {tActions("cancel")}
            </Button>
            <Button
              disabled={save.isPending || !(orderNumber || current)}
              onClick={submit}
              size="sm"
              type="button"
            >
              {save.isPending && (
                <Loader2Icon
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              )}
              {tActions("save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}
