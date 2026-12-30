"use client"

import { Skeleton } from "@chatbotx.io/ui/components/ui/skeleton"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useEffect, useMemo, useRef, useState } from "react"
import {
  type GridComponents,
  Virtuoso,
  type VirtuosoHandle,
} from "react-virtuoso"
import { toast } from "sonner"
import { useWorkspaceId } from "@/hooks/routing"
import { useChatStore } from "../chat/store/chat-store-provider"
import { ConversationInfo } from "../conversations/components/conversation-info"
import { changeMessageAttributesAction } from "./actions/change-message-attributes.action"
import { deleteMessageAction } from "./actions/delete-message.action"
import { editMessageAction } from "./actions/edit-message.action"
import { reactToMessageAction } from "./actions/react-to-message.action"
import { MessageItem } from "./components/message-item"
import { useSendClock } from "./hooks/use-send-clock"
import { resolveMessageReactions } from "./lib/reactions"
import { resolveReplyQuotes } from "./lib/reply-quote"
import { hasSending, sendStatusOf } from "./lib/send-progress"
import { useSenderLabel } from "./lib/use-sender-label"
import type { MessageResourceWithRelations } from "./schema/resource"

const MESSAGE_LIST_PER_PAGE = 20
const START_INDEX = 100_000
// Jumping to a search result pages back through the chat until the message is
// loaded: bigger pages, and a cap so a very old message cannot load forever.
const SEEK_PER_PAGE = 50
const SEEK_MAX_PAGES = 40
const HIGHLIGHT_MS = 4000

export function MessageList() {
  const workspaceId = useWorkspaceId()
  const t = useTranslations()

  const {
    messages,
    loadMoreMessages,
    isLoadMoreMessage,
    hasNextMessagePage,
    activeConversationId,
    setReplyToMessage,
    markMessagesDeleted,
    markMessagesRestored,
    updateMessageText,
    updateMessageAttributes,
    appendMessage,
    conversations,
    focusMessage,
    clearFocusMessage,
  } = useChatStore((state) => state)
  const senderLabel = useSenderLabel()
  const virtuosoRef = useRef<VirtuosoHandle>(null)
  const seekPagesRef = useRef(0)
  const [highlightedId, setHighlightedId] = useState<string | null>(null)
  const activeConversation = conversations.find(
    (conversation) => conversation.id === activeConversationId,
  )

  const { execute: deleteMessage } = useAction(
    deleteMessageAction.bind(null, workspaceId, activeConversationId ?? ""),
    {
      onSuccess: () => {
        toast.success(t("messages.deleteMessageSuccess"))
      },
      onError: ({ error, input }) => {
        markMessagesRestored([input.id])
        toast.error(error.serverError)
      },
    },
  )

  const { execute: editMessage } = useAction(
    editMessageAction.bind(null, workspaceId, activeConversationId ?? ""),
    {
      onSuccess: ({ data }) => {
        if (data?.messageId) {
          updateMessageText(data.messageId, data.newText, {
            newAttachmentPath: data.newAttachmentPath,
            newAttachmentPublicUrl: data.newAttachmentPublicUrl,
            newAttachmentMimeType: data.newAttachmentMimeType,
            newAttachmentWidth: data.newAttachmentWidth,
            newAttachmentHeight: data.newAttachmentHeight,
            removedAttachment: data.removedAttachment,
          })
        }
        toast.success(t("messages.editMessageSuccess"))
      },
      onError: ({ error }) => {
        toast.error(error.serverError)
      },
    },
  )

  const {
    execute: reactToMessage,
    isPending: isReactPending,
    input: reactInput,
  } = useAction(
    reactToMessageAction.bind(null, workspaceId, activeConversationId ?? ""),
    {
      onSuccess: ({ data }) => {
        if (data?.reaction) {
          appendMessage(data.reaction as MessageResourceWithRelations)
        }
      },
      onError: ({ error }) => {
        toast.error(error.serverError ?? t("messages.reactFailed"))
      },
    },
  )

  // Reacting goes through Messenger's Send API, so it is only offered on a
  // contact's message that sits on a Messenger inbox.
  const messengerContactInboxIds = useMemo(
    () =>
      new Set(
        (activeConversation?.contactInboxes ?? [])
          .filter((contactInbox) => contactInbox.channel === "messenger")
          .map((contactInbox) => contactInbox.id),
      ),
    [activeConversation],
  )
  const canReactTo = (message: MessageResourceWithRelations) =>
    message.messageType === "incoming" &&
    message.type !== "comment" &&
    Boolean(message.sourceId) &&
    messengerContactInboxIds.has(message.contactInboxId)

  const { execute: changeMessageAttributes } = useAction(
    changeMessageAttributesAction.bind(
      null,
      workspaceId,
      activeConversationId ?? "",
    ),
    {
      onSuccess: ({ data, input }) => {
        if (data?.messageId) {
          const current = messages.find((m) => m.id === data.messageId)
          const currentAttrs =
            (current?.attributes as {
              liked?: boolean
              hidden?: boolean
            } | null) ?? {}
          updateMessageAttributes(data.messageId, {
            liked:
              input.liked === undefined
                ? (currentAttrs.liked ?? false)
                : input.liked,
            hidden:
              input.hidden === undefined
                ? (currentAttrs.hidden ?? false)
                : input.hidden,
          })
        }
      },
      onError: ({ error }) => {
        toast.error(error.serverError)
      },
    },
  )

  const handleReplyComment = (comment: { commentId: string; text: string }) => {
    const message = messages.find((m) => m.sourceId === comment.commentId)
    if (message) {
      setReplyToMessage(message)
    }
  }

  const handlePrivateReplyComment = (comment: {
    commentId: string
    text: string
  }) => {
    const message = messages.find((m) => m.sourceId === comment.commentId)
    if (message) {
      setReplyToMessage(message, true)
    }
  }

  const handleDeleteComment = ({
    id,
    createdAt,
  }: {
    id: string
    createdAt: Date
  }) => {
    markMessagesDeleted([id])
    deleteMessage({
      id,
      createdAt,
    })
  }

  const handleEditMessage = (message: {
    id: string
    createdAt: Date
    text: string
    newAttachmentPath?: string
    newAttachmentPublicUrl?: string
    newAttachmentMimeType?: string
    newAttachmentName?: string
    newAttachmentSize?: number
    removeAttachment?: boolean
  }) => {
    editMessage({
      messageId: message.id,
      createdAt: message.createdAt,
      newText: message.text,
      newAttachmentPath: message.newAttachmentPath,
      newAttachmentPublicUrl: message.newAttachmentPublicUrl,
      newAttachmentMimeType: message.newAttachmentMimeType,
      newAttachmentName: message.newAttachmentName,
      newAttachmentSize: message.newAttachmentSize,
      removeAttachment: message.removeAttachment,
    })
  }

  const handleChangeLikeState = (message: MessageResourceWithRelations) => {
    const current =
      (message.attributes as { liked?: boolean; hidden?: boolean } | null) ?? {}
    changeMessageAttributes({
      messageId: message.id,
      createdAt: message.createdAt,
      liked: !current.liked,
    })
  }

  const handleChangeHideState = (message: MessageResourceWithRelations) => {
    const current =
      (message.attributes as { liked?: boolean; hidden?: boolean } | null) ?? {}
    changeMessageAttributes({
      messageId: message.id,
      createdAt: message.createdAt,
      hidden: !current.hidden,
    })
  }

  // Reactions are pinned on the bubble they belong to; their activity rows
  // drop out of the list. Everything Virtuoso sees (data, prepend math) is
  // based on `visibleMessages` so the indexes stay consistent.
  const { reactions, visibleMessages } = useMemo(() => {
    const resolved = resolveMessageReactions(messages)
    return {
      reactions: resolved.byMessageId,
      visibleMessages:
        resolved.hiddenMessageIds.size === 0
          ? messages
          : messages.filter(
              (message) => !resolved.hiddenMessageIds.has(message.id),
            ),
    }
  }, [messages])

  const [firstItemIndex, setFirstItemIndex] = useState(START_INDEX)
  const prevLengthRef = useRef(0)
  const prependPendingRef = useRef(false)
  const didAutoSelectCommentRef = useRef(false)

  // biome-ignore lint/correctness/useExhaustiveDependencies: wip
  useEffect(() => {
    setFirstItemIndex(START_INDEX)
    prevLengthRef.current = 0
    prependPendingRef.current = false
    didAutoSelectCommentRef.current = false
    if (activeConversationId) {
      loadMoreMessages(workspaceId, MESSAGE_LIST_PER_PAGE)
    }
  }, [activeConversationId])

  // biome-ignore lint/correctness/useExhaustiveDependencies: only runs once per conversation activation
  useEffect(() => {
    if (didAutoSelectCommentRef.current) {
      return
    }
    if (messages.length === 0) {
      return
    }
    didAutoSelectCommentRef.current = true
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i]
      if (
        message.messageType === "incoming" &&
        message.type === "comment" &&
        message.deletedAt == null &&
        message.sourceId
      ) {
        setReplyToMessage(message)
        break
      }
    }
  }, [messages])

  useEffect(() => {
    const prevLength = prevLengthRef.current
    const delta = visibleMessages.length - prevLength
    if (delta > 0 && prependPendingRef.current) {
      setFirstItemIndex((idx) => idx - delta)
      prependPendingRef.current = false
    }
    prevLengthRef.current = visibleMessages.length
  }, [visibleMessages.length])

  // Jump to a search result: page back until the message is loaded, then
  // scroll to it and mark it for a moment.
  // biome-ignore lint/correctness/useExhaustiveDependencies: driven by the target and by each loaded page
  useEffect(() => {
    if (!focusMessage || focusMessage.conversationId !== activeConversationId) {
      seekPagesRef.current = 0
      return
    }
    if (messages.length === 0 || isLoadMoreMessage) {
      return
    }
    const index = visibleMessages.findIndex(
      (message) => message.id === focusMessage.id,
    )
    if (index >= 0) {
      const id = focusMessage.id
      seekPagesRef.current = 0
      clearFocusMessage()
      setHighlightedId(id)
      // Not cleaned up by this effect: clearing the target re-runs it, which
      // would cancel the scroll. After the prepend's index shift has applied.
      setTimeout(() => {
        virtuosoRef.current?.scrollToIndex({ index, align: "center" })
      }, 150)
      setTimeout(() => {
        setHighlightedId((current) => (current === id ? null : current))
      }, HIGHLIGHT_MS)
      return
    }
    const oldest = messages[0]
    const passedIt =
      new Date(oldest.createdAt).getTime() <
      new Date(focusMessage.createdAt).getTime()
    if (
      passedIt ||
      !hasNextMessagePage ||
      seekPagesRef.current >= SEEK_MAX_PAGES
    ) {
      seekPagesRef.current = 0
      clearFocusMessage()
      toast.error(t("messages.search.notReachable"))
      return
    }
    seekPagesRef.current += 1
    prependPendingRef.current = true
    loadMoreMessages(workspaceId, SEEK_PER_PAGE).catch(() => {
      clearFocusMessage()
      toast.error(t("messages.errorLoadingData"))
    })
  }, [focusMessage, messages, isLoadMoreMessage, activeConversationId])

  const replyQuotes = useMemo(() => resolveReplyQuotes(messages), [messages])
  const now = useSendClock(hasSending(messages, Date.now()))

  const jumpToMessage = (id: string) => {
    const index = visibleMessages.findIndex((message) => message.id === id)
    if (index < 0) {
      return
    }
    virtuosoRef.current?.scrollToIndex({ index, align: "center" })
    setHighlightedId(id)
    setTimeout(() => {
      setHighlightedId((current) => (current === id ? null : current))
    }, HIGHLIGHT_MS)
  }

  const loadMoreItems = () => {
    if (isLoadMoreMessage || !hasNextMessagePage || messages.length === 0) {
      return
    }
    prependPendingRef.current = true
    loadMoreMessages(workspaceId, MESSAGE_LIST_PER_PAGE)
  }

  return (
    // `min-h-0`: Virtuoso's scroller is `height: 100%`, so without it this item
    // is floored at the full list height and pushes the composer below the fold
    // instead of scrolling inside itself.
    <div className="flex min-h-0 flex-1 flex-col px-3">
      <Virtuoso
        alignToBottom={true}
        components={{
          List: MessageComponentList,
          Header: MessageComponentHeader,
        }}
        data={visibleMessages}
        firstItemIndex={firstItemIndex}
        followOutput
        initialTopMostItemIndex={{ index: "LAST" }}
        itemContent={(_, message) => {
          const replyQuote = replyQuotes.get(message.id)
          const quotedId = replyQuote?.message?.id
          return (
            <MessageItem
              highlighted={message.id === highlightedId}
              isReactPending={
                isReactPending && reactInput?.messageId === message.id
              }
              key={message.id}
              message={message}
              onChangeHide={() => handleChangeHideState(message)}
              onChangeLike={() => handleChangeLikeState(message)}
              onDelete={() => {
                handleDeleteComment({
                  id: message.id,
                  createdAt: message.createdAt,
                })
              }}
              onEdit={handleEditMessage}
              onJumpToQuoted={
                quotedId ? () => jumpToMessage(quotedId) : undefined
              }
              onPrivateReply={handlePrivateReplyComment}
              onReact={
                canReactTo(message)
                  ? (emoji) =>
                      reactToMessage({
                        messageId: message.id,
                        createdAt: message.createdAt,
                        emoji,
                      })
                  : undefined
              }
              onReply={handleReplyComment}
              reaction={reactions.get(message.id)}
              replyQuote={replyQuote}
              senderLabel={
                message.messageType === "outgoing" ? senderLabel(message) : null
              }
              sendStatus={sendStatusOf(message, now)}
              showTime
            />
          )
        }}
        ref={virtuosoRef}
        startReached={loadMoreItems}
      />
    </div>
  )
}

const MessageComponentHeader: GridComponents["Header"] = () => {
  const { isLoadMoreMessage } = useChatStore((state) => state)

  return (
    <>
      <ConversationInfo />
      {isLoadMoreMessage && (
        <div className="flex items-center space-x-2 px-3 py-2">
          <Skeleton className="h-8 w-3/5 rounded-xl" />
        </div>
      )}
    </>
  )
}

const MessageComponentList: GridComponents["List"] = ({
  children,
  ...props
}) => (
  <div
    {...props}
    className="virtuoso-item-list flex flex-col gap-1.5 [&>div:first-child]:mt-3"
  >
    {children}
  </div>
)
