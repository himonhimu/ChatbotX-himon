"use client"

import { SelectField } from "@chatbotx.io/ui/components/form/select-field"
import { SwitchField } from "@chatbotx.io/ui/components/form/switch-field"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@chatbotx.io/ui/components/ui/dialog"
import { Form } from "@chatbotx.io/ui/components/ui/form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { HistoryIcon, Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import { z } from "zod"
import { CoexistSyncScopeFields } from "@/features/channel-connect/components/coexist-sync-scope-fields"
import { setCoexist } from "@/features/channel-connect/lib/coexist-client"
import {
  type CoexistSyncScopeFormValues,
  isValidConversationLimit,
  parseSyncSince,
  toCoexistSyncScope,
} from "@/features/channel-connect/lib/coexist-sync-scope"
import {
  COEXIST_SYNC_DEFAULT_CONVERSATIONS,
  COEXIST_SYNC_MAX_CONVERSATIONS,
  COEXIST_SYNC_MIN_CONVERSATIONS,
  coexistSyncModes,
} from "@/features/channel-connect/schema/coexist"
import { orpc } from "@/lib/orpc/query"
import type { MessengerSyncTargetResource } from "../schema/query"

type SyncHistoryFormValues = CoexistSyncScopeFormValues & {
  integrationId: string
  aiReadsSyncedHistory: boolean
}

/**
 * The form behind the inbox's "Sync history" dialog: which connected Page,
 * and how much of its history (the same scope choice the connect picker
 * offers). Defaults to the most recent conversations — a later, deliberate
 * sync is rarely meant to pull the whole inbox again.
 */
function useSyncHistoryForm(pages: MessengerSyncTargetResource[]) {
  const t = useTranslations()
  const schema = z
    .object({
      integrationId: z.string().min(1),
      aiReadsSyncedHistory: z.boolean(),
      syncMode: z.enum(coexistSyncModes),
      syncConversationLimit: z.number().optional(),
      syncSince: z.string().optional(),
    })
    .superRefine((values, ctx) => {
      if (
        values.syncMode === "recent" &&
        !isValidConversationLimit(values.syncConversationLimit)
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["syncConversationLimit"],
          message: t("coexist.syncScope.validation.limit", {
            min: COEXIST_SYNC_MIN_CONVERSATIONS,
            max: COEXIST_SYNC_MAX_CONVERSATIONS,
          }),
        })
      }
      if (values.syncMode === "since" && !parseSyncSince(values.syncSince)) {
        ctx.addIssue({
          code: "custom",
          path: ["syncSince"],
          message: t("coexist.syncScope.validation.since"),
        })
      }
    })

  return useForm<SyncHistoryFormValues>({
    resolver: zodResolver(schema),
    mode: "onChange",
    defaultValues: {
      integrationId: pages[0]?.integrationId ?? "",
      aiReadsSyncedHistory: pages[0]?.aiReadsSyncedHistory ?? false,
      syncMode: "recent",
      syncConversationLimit: COEXIST_SYNC_DEFAULT_CONVERSATIONS,
      syncSince: undefined,
    },
  })
}

function SyncHistoryForm({
  workspaceId,
  pages,
  onClose,
}: {
  workspaceId: string
  pages: MessengerSyncTargetResource[]
  onClose: () => void
}) {
  const t = useTranslations()
  const queryClient = useQueryClient()
  const form = useSyncHistoryForm(pages)

  const handleSubmit = form.handleSubmit(async (values) => {
    const syncScope = toCoexistSyncScope(values)
    if (!syncScope) {
      return
    }
    const result = await setCoexist({
      workspaceId,
      channel: "messenger",
      integrationId: values.integrationId,
      enabled: true,
      aiReadsSyncedHistory: values.aiReadsSyncedHistory,
      syncScope,
      t: (key) => t(key),
    })
    if (!result.ok) {
      // `reported` failures were already toasted by the shared client.
      if (!result.reported) {
        toast.error(result.text)
      }
      return
    }
    toast.success(t("coexist.success.enabled"))
    await queryClient.invalidateQueries({
      queryKey: orpc.coexistAPIs.listInboxCoexistProgressAuthenticatedAPI.key({
        input: { workspaceId },
      }),
    })
    onClose()
  })

  return (
    <Form {...form}>
      <form className="space-y-4" onSubmit={handleSubmit}>
        {pages.length > 1 && (
          <SelectField<SyncHistoryFormValues>
            label={t("coexist.inbox.syncPage")}
            name="integrationId"
            options={pages.map((page) => ({
              value: page.integrationId,
              label: page.name,
            }))}
            required
          />
        )}

        <CoexistSyncScopeFields appliesToAll={false} />

        <SwitchField<SyncHistoryFormValues>
          description={t("coexist.aiReadsSyncedHistoryHelper")}
          label={t("coexist.aiReadsSyncedHistoryLabel")}
          name="aiReadsSyncedHistory"
        />

        <div className="flex justify-end gap-2">
          <Button onClick={onClose} type="button" variant="ghost">
            {t("actions.cancel")}
          </Button>
          <Button disabled={form.formState.isSubmitting} type="submit">
            {form.formState.isSubmitting && (
              <Loader2Icon className="animate-spin" />
            )}
            {t("coexist.inbox.startSync")}
          </Button>
        </div>
      </form>
    </Form>
  )
}

/**
 * Inbox entry point for syncing Messenger history AFTER a Page is connected:
 * a button that opens the Page + scope dialog. Renders nothing for a
 * workspace with no connected Messenger Page.
 */
export function InboxSyncHistoryDialog({
  workspaceId,
}: {
  workspaceId: string
}) {
  const t = useTranslations()
  const [open, setOpen] = useState(false)
  const { data } = useQuery(
    orpc.coexistAPIs.listMessengerSyncTargetsAuthenticatedAPI.queryOptions({
      input: { workspaceId },
    }),
  )
  const pages = data?.pages ?? []
  if (pages.length === 0) {
    return null
  }

  return (
    <div className="flex shrink-0 justify-end px-3 pt-2">
      <Dialog onOpenChange={setOpen} open={open}>
        <DialogTrigger
          render={
            <Button size="sm" variant="outline">
              <HistoryIcon aria-hidden="true" />
              {t("coexist.inbox.syncHistory")}
            </Button>
          }
        />
        <DialogContent className="max-h-screen max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t("coexist.inbox.syncDialogTitle")}</DialogTitle>
            <DialogDescription>
              {t("coexist.inbox.syncDialogDescription")}
            </DialogDescription>
          </DialogHeader>
          {/* Mounted only while open, so each opening starts from defaults. */}
          {open && (
            <SyncHistoryForm
              onClose={() => setOpen(false)}
              pages={pages}
              workspaceId={workspaceId}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
