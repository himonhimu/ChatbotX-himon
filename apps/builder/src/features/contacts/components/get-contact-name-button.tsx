"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import { Loader2Icon, UserRoundSearchIcon } from "lucide-react"
import { useTranslations } from "next-intl"
import { useState } from "react"
import { toast } from "sonner"
import { useChatStore } from "@/features/chat/store/chat-store-provider"
import { refreshContactProfileAction } from "../actions/refresh-contact-profile.action"
import { selectRefreshTarget } from "../hooks/use-auto-refresh-contact-profile"

type GetContactNameButtonProps = {
  workspaceId: string
  conversationId: string
}

/**
 * The inbox thread's "Get contact name" button — the manual counterpart of
 * `useAutoRefreshContactProfile`, which tries once, silently, when a nameless
 * conversation is opened. Same action and same eligibility (`selectRefreshTarget`:
 * a nameless contact on a channel that can be asked for a profile), but with a
 * spinner and an outcome toast, and it can be pressed again. Renders nothing
 * once the contact has a name.
 */
export function GetContactNameButton({
  workspaceId,
  conversationId,
}: GetContactNameButtonProps) {
  const t = useTranslations("coexist.inbox")
  const updateContact = useChatStore((state) => state.updateContact)
  const conversation = useChatStore((state) =>
    state.conversations.find((candidate) => candidate.id === conversationId),
  )
  const [isLoading, setIsLoading] = useState(false)

  // A conversation pushed in over realtime can arrive without its
  // contactInboxes; treat that as "nothing to refresh" instead of crashing.
  const target = conversation?.contactInboxes
    ? selectRefreshTarget(conversation)
    : null
  if (!target) {
    return null
  }

  const handleClick = async () => {
    setIsLoading(true)
    try {
      const result = await refreshContactProfileAction(
        workspaceId,
        target.contactId,
        { contactInboxId: target.contactInboxId },
      )
      const outcome = result?.data
      if (outcome?.status === "updated") {
        updateContact(target.contactId, outcome.contact)
        toast.success(t("contactNameUpdated"))
      } else if (outcome?.status === "unavailable") {
        toast.error(t("contactNameUnavailable"))
      } else if (
        outcome?.status === "skipped" &&
        outcome.reason === "coolingDown"
      ) {
        toast.info(t("contactNameCoolingDown"))
      } else {
        toast.error(t("contactNameFailed"))
      }
    } catch {
      toast.error(t("contactNameFailed"))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Button
      aria-busy={isLoading}
      disabled={isLoading}
      onClick={handleClick}
      size="sm"
      type="button"
      variant="ghost"
    >
      {isLoading ? (
        <Loader2Icon aria-hidden="true" className="animate-spin" />
      ) : (
        <UserRoundSearchIcon aria-hidden="true" />
      )}
      {isLoading ? t("gettingContactName") : t("getContactName")}
    </Button>
  )
}
