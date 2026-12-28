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
import { BanIcon, Loader2Icon, Undo2Icon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useId, useState } from "react"
import { toast } from "sonner"
import {
  excludeOrderAction,
  restoreOrderAction,
} from "../actions/order-exclusion.actions"
import type { OrderExclusionActionResult } from "../schema"

type OrderRef = { workspaceId: string; messageId: string }

const NOTE_MAX = 200

export function ExcludeOrderButton({ workspaceId, messageId }: OrderRef) {
  const t = useTranslations("agentReports.orders.excluded")
  const tActions = useTranslations("actions")
  const router = useRouter()
  const noteId = useId()
  const [open, setOpen] = useState(false)
  const [note, setNote] = useState("")

  const exclude = useAction(excludeOrderAction, {
    onSuccess: ({ data }: { data?: OrderExclusionActionResult }) => {
      if (data?.error) {
        toast.error(t("failed"))
        return
      }
      toast.success(t("done"))
      setOpen(false)
      router.refresh()
    },
    onError: () => toast.error(t("failed")),
  })

  const submit = () => {
    const text = note.trim() || t("defaultNote")
    exclude.execute({ workspaceId, messageId, note: text })
  }

  return (
    <>
      <Button
        className="h-7 px-2 text-xs"
        onClick={() => {
          setNote(t("defaultNote"))
          setOpen(true)
        }}
        size="sm"
        type="button"
        variant="ghost"
      >
        <BanIcon aria-hidden="true" className="size-3" />
        {t("exclude")}
      </Button>

      <Dialog onOpenChange={setOpen} open={open}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("dialogTitle")}</DialogTitle>
            <DialogDescription>{t("dialogDescription")}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={noteId}>{t("note")}</Label>
            <Input
              autoFocus
              id={noteId}
              maxLength={NOTE_MAX}
              onChange={(event) => setNote(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault()
                  submit()
                }
              }}
              value={note}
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
              disabled={exclude.isPending}
              onClick={submit}
              size="sm"
              type="button"
            >
              {exclude.isPending && (
                <Loader2Icon
                  aria-hidden="true"
                  className="size-4 animate-spin"
                />
              )}
              {t("exclude")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

export function RestoreOrderButton({ workspaceId, messageId }: OrderRef) {
  const t = useTranslations("agentReports.orders.excluded")
  const router = useRouter()

  const restore = useAction(restoreOrderAction, {
    onSuccess: ({ data }: { data?: OrderExclusionActionResult }) => {
      if (data?.error) {
        toast.error(t("failed"))
        return
      }
      toast.success(t("restored"))
      router.refresh()
    },
    onError: () => toast.error(t("failed")),
  })

  return (
    <Button
      className="h-7 px-2 text-xs"
      disabled={restore.isPending}
      onClick={() => restore.execute({ workspaceId, messageId })}
      size="sm"
      type="button"
      variant="ghost"
    >
      {restore.isPending ? (
        <Loader2Icon aria-hidden="true" className="size-3 animate-spin" />
      ) : (
        <Undo2Icon aria-hidden="true" className="size-3" />
      )}
      {t("restore")}
    </Button>
  )
}
