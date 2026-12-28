"use client"

import { useTranslations } from "next-intl"
import { useCallback, useMemo } from "react"
import { useUserStore } from "@/features/users/provider/user-store-context"
import { resolveSenderLabel } from "./sender"

/**
 * Names a message's sender for the inbox: the customer, the team member who
 * sent it from this panel, "MBI" for the Page's own sends from outside it, or
 * the bot. Needs the workspace's user store, so it is inbox-only.
 */
export function useSenderLabel() {
  const t = useTranslations("messages.sender")
  const workspaceMembers = useUserStore((state) => state.workspaceMembers)

  const userNames = useMemo(() => {
    const names = new Map<string, string>()
    for (const member of workspaceMembers) {
      const name = member.user?.name
      if (member.user?.id && name) {
        names.set(String(member.user.id), name)
      }
    }
    return names
  }, [workspaceMembers])

  const labels = useMemo(
    () => ({
      customer: t("customer"),
      mbi: t("mbi"),
      bot: t("bot"),
      unknownUser: t("unknownUser"),
    }),
    [t],
  )

  return useCallback(
    (message: Parameters<typeof resolveSenderLabel>[0]) =>
      resolveSenderLabel(message, userNames, labels),
    [userNames, labels],
  )
}
