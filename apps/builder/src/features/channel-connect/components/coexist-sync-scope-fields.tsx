"use client"

import { DatePickerField } from "@chatbotx.io/ui/components/form/date-picker-field"
import { InputNumberField } from "@chatbotx.io/ui/components/form/input-number-field"
import { RadioGroupField } from "@chatbotx.io/ui/components/form/radio-group-field"
import { useTranslations } from "next-intl"
import { useFormContext, useWatch } from "react-hook-form"
import {
  COEXIST_SYNC_SINCE_FORMAT,
  type CoexistSyncScopeFormValues,
} from "../lib/coexist-sync-scope"
import {
  COEXIST_SYNC_MAX_CONVERSATIONS,
  COEXIST_SYNC_MIN_CONVERSATIONS,
} from "../schema/coexist"

/**
 * "How much history to sync" — rendered under the picker list once at least
 * one row opted into sync, on channels whose pull honours a scope (Messenger).
 * One answer for the whole step: every syncing row is sent the same scope.
 * Must sit inside the picker's `<Form>`; it reads and writes the three
 * `CoexistSyncScopeFormValues` fields of that form.
 */
export function CoexistSyncScopeFields({
  appliesToAll = true,
}: {
  /** Show the "applies to every account in this step" note (multi-row picker). */
  appliesToAll?: boolean
}) {
  const t = useTranslations()
  const { control } = useFormContext<CoexistSyncScopeFormValues>()
  const mode = useWatch({ control, name: "syncMode" })

  return (
    <section className="space-y-3 rounded-lg border p-3">
      <RadioGroupField<CoexistSyncScopeFormValues>
        description={
          appliesToAll ? t("coexist.syncScope.appliesToAll") : undefined
        }
        label={t("coexist.syncScope.title")}
        name="syncMode"
        options={[
          {
            value: "all",
            label: t("coexist.syncScope.all"),
            description: t("coexist.syncScope.allDescription"),
          },
          {
            value: "recent",
            label: t("coexist.syncScope.recent"),
            description: t("coexist.syncScope.recentDescription"),
          },
          {
            value: "since",
            label: t("coexist.syncScope.since"),
            description: t("coexist.syncScope.sinceDescription"),
          },
        ]}
      />

      {mode === "recent" && (
        <InputNumberField<CoexistSyncScopeFormValues>
          description={t("coexist.syncScope.limitHelper", {
            min: COEXIST_SYNC_MIN_CONVERSATIONS,
            max: COEXIST_SYNC_MAX_CONVERSATIONS,
          })}
          label={t("coexist.syncScope.limitLabel")}
          max={COEXIST_SYNC_MAX_CONVERSATIONS}
          min={COEXIST_SYNC_MIN_CONVERSATIONS}
          name="syncConversationLimit"
          required
        />
      )}

      {mode === "since" && (
        <DatePickerField<CoexistSyncScopeFormValues>
          dateTimeFormat={COEXIST_SYNC_SINCE_FORMAT}
          disabled={{ after: new Date() }}
          label={t("coexist.syncScope.sinceLabel")}
          name="syncSince"
          required
        />
      )}
    </section>
  )
}
