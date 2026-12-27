"use client"

import { Button } from "@chatbotx.io/ui/components/ui/button"
import { useMutation } from "@tanstack/react-query"
import { ExternalLinkIcon, Loader2Icon } from "lucide-react"
import { useTranslations } from "next-intl"
import { toast } from "sonner"
import { useChatStore } from "@/features/chat/store/chat-store-provider"
import { client } from "@/lib/orpc/orpc"

type ViewFacebookProfileButtonProps = {
  workspaceId: string
  conversationId: string
}

/**
 * The inbox thread's "View on Facebook" button. Meta exposes no personal
 * profile link for a Messenger customer, so this opens their thread in the
 * Page's Facebook inbox, where the profile is one click away. Renders nothing
 * unless the conversation sits on a Messenger inbox.
 *
 * The tab is opened synchronously in the click handler and pointed at the link
 * once it resolves — opening it after the request would be blocked as a popup.
 */
export function ViewFacebookProfileButton({
  workspaceId,
  conversationId,
}: ViewFacebookProfileButtonProps) {
  const t = useTranslations("coexist.inbox")
  const isMessenger = useChatStore((state) =>
    state.conversations
      .find((conversation) => conversation.id === conversationId)
      ?.contactInboxes?.some(
        (contactInbox) => contactInbox.channel === "messenger",
      ),
  )

  const mutation = useMutation({
    mutationFn: async (tab: Window | null) => {
      try {
        const { url } =
          await client.coexistAPIs.getConversationFacebookLinkAuthenticatedAPI({
            workspaceId,
            conversationId,
          })
        if (!url) {
          tab?.close()
          toast.info(t("facebookProfileUnavailable"))
          return
        }
        if (tab) {
          tab.location.href = url
        } else {
          window.location.assign(url)
        }
      } catch (error) {
        tab?.close()
        throw error
      }
    },
    onError: () => {
      toast.error(t("facebookProfileFailed"))
    },
  })

  if (!isMessenger) {
    return null
  }

  const openProfile = () => {
    const tab = window.open("", "_blank")
    if (tab) {
      tab.opener = null
    }
    mutation.mutate(tab)
  }

  return (
    <Button
      disabled={mutation.isPending}
      onClick={openProfile}
      size="sm"
      type="button"
      variant="outline"
    >
      {mutation.isPending ? (
        <Loader2Icon className="animate-spin" />
      ) : (
        <ExternalLinkIcon />
      )}
      {t("viewFacebookProfile")}
    </Button>
  )
}
