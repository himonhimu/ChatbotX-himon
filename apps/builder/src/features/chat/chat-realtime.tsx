"use client"

import {
  type RealtimeEventData,
  RealtimeEventType,
} from "@chatbotx.io/partysocket-config"
import usePartySocket from "partysocket/react"
import { useEffect, useRef } from "react"
import { useWorkspaceId } from "@/hooks/routing"
import { authClient } from "@/lib/auth/auth-client"
import type { MessageResourceWithRelations } from "../messages/schema/resource"
import { useTenantSettings } from "../tenant"
import { useChatStore } from "./store/chat-store-provider"

// A proxy in front of the server closes a connection that stays silent for
// too long; a small message well inside that limit keeps it open.
const KEEP_ALIVE_MS = 30_000
// Reconnecting, coming back online and returning to the tab often happen
// together: one catch-up covers them.
const CATCH_UP_MIN_GAP_MS = 5000

export function ChatRealtime() {
  const workspaceId = useWorkspaceId()
  const { wsUrl } = useTenantSettings()

  const {
    handleNewMessage,
    markMessagesDeleted,
    markMessageFailed,
    assignMessageCommentId,
    updateMessageText,
    updateContact,
    updateConversations,
    catchUp,
  } = useChatStore((state) => state)

  // Messages that arrive while the connection is down are never replayed, so
  // whatever might have been missed is fetched again.
  const hasConnected = useRef(false)
  const lastCatchUp = useRef(0)
  const catchUpRef = useRef<() => void>(() => undefined)
  catchUpRef.current = () => {
    const now = Date.now()
    if (now - lastCatchUp.current < CATCH_UP_MIN_GAP_MS) {
      return
    }
    lastCatchUp.current = now
    catchUp(workspaceId).catch(() => {
      // The next reconnect or return to the tab tries again.
    })
  }

  const socket = usePartySocket({
    host: wsUrl,
    room: workspaceId,
    party: "workspaces",
    // protocol: "ws",

    query: async () => {
      const oneTimeToken = await authClient.oneTimeToken.generate()

      return {
        token: oneTimeToken.data?.token,
      }
    },

    onOpen() {
      // The first connection has nothing to catch up on.
      if (hasConnected.current) {
        catchUpRef.current()
      }
      hasConnected.current = true
    },
    onMessage(e) {
      try {
        const { eventType, data } = JSON.parse(e.data) as RealtimeEventData
        switch (eventType) {
          case RealtimeEventType.messageCreated:
            handleNewMessage(data as MessageResourceWithRelations)
            break
          case RealtimeEventType.messageDeleted:
            markMessagesDeleted(data.messageIds)
            break
          case RealtimeEventType.messageIdAssigned:
            assignMessageCommentId(data.messageId, data.commentId)
            break
          case RealtimeEventType.messageFailed:
            markMessageFailed(data.messageId, data.clientId, data.error)
            break
          case RealtimeEventType.messageUpdated:
            updateMessageText(data.messageId, data.newText, {
              newAttachmentPath: data.newAttachmentPath ?? null,
              newAttachmentPublicUrl: data.newAttachmentPublicUrl ?? null,
              newAttachmentMimeType: data.newAttachmentMimeType ?? null,
              newAttachmentWidth: data.newAttachmentWidth,
              newAttachmentHeight: data.newAttachmentHeight,
              removedAttachment: data.removedAttachment ?? false,
            })
            break
          case RealtimeEventType.contactBlocked:
            updateContact(data.contactId, {
              blockedAt: new Date(),
            })
            break
          case RealtimeEventType.contactUnblocked:
            updateContact(data.contactId, {
              blockedAt: null,
            })
            break
          case RealtimeEventType.conversationAssigned:
            updateConversations(data.conversationIds, {
              assignedUserId: data.assignedUserId,
              assignedInboxTeamId: data.assignedInboxTeamId,
            })
            break
          default:
            break
        }
      } catch (error) {
        console.error("Unable to parse realtime message", error)
      }
    },
    // onClose() {},
    // onError() {},
  })

  useEffect(() => {
    const keepAlive = setInterval(() => {
      if (socket.readyState === WebSocket.OPEN) {
        socket.send("ping")
      }
    }, KEEP_ALIVE_MS)
    // A phone or a background tab can freeze the page without the connection
    // ever reporting a close.
    const onReturn = () => {
      if (document.visibilityState === "visible" && hasConnected.current) {
        catchUpRef.current()
      }
    }
    document.addEventListener("visibilitychange", onReturn)
    window.addEventListener("online", onReturn)
    return () => {
      clearInterval(keepAlive)
      document.removeEventListener("visibilitychange", onReturn)
      window.removeEventListener("online", onReturn)
    }
  }, [socket])

  return <div />
}
