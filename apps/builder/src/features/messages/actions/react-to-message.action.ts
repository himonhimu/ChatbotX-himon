"use server"

import {
  contactInboxService,
  messengerIntegrationService,
} from "@chatbotx.io/business"
import { ChatbotXException } from "@chatbotx.io/business/errors"
import { createMessageRepository } from "@chatbotx.io/database/repositories"
import { sendPageReaction } from "@chatbotx.io/integration-messenger/apis/message"
import type { MessengerAuthValue } from "@chatbotx.io/integration-messenger/schema"
import { getChildLogger } from "@chatbotx.io/logger"
import { RealtimeEventType } from "@chatbotx.io/partysocket-config"
import { contentTypes, messageTypes } from "@chatbotx.io/sdk"
import { createId, zodBigintAsString } from "@chatbotx.io/utils"
import { ChatJobAction, chatQueue } from "@chatbotx.io/worker-config"
import { workspaceActionClient } from "@/lib/safe-action"
import { pageReactionSourceId } from "../lib/reactions"
import { reactToMessageRequest } from "../schema/mutation"

const logger = getChildLogger("react-to-message")

/**
 * An agent reacts to a contact's Messenger message from the inbox. The
 * reaction is sent to Facebook first; only once Facebook accepts it is it
 * recorded — as a hidden `activity` row the thread folds onto the reacted
 * bubble (see `lib/reactions.ts`), the same convention the worker uses for the
 * contact's own reactions, so no message row is ever rewritten.
 */
export const reactToMessageAction = workspaceActionClient
  .bindArgsSchemas([zodBigintAsString(), zodBigintAsString()])
  .inputSchema(reactToMessageRequest)
  .action(async (props) => {
    const {
      bindArgsParsedInputs: [workspaceId, conversationId],
      parsedInput: { messageId, createdAt, emoji },
      ctx,
    } = props

    const repository = await createMessageRepository()
    const message = await repository.findById({
      id: messageId,
      createdAt,
      workspaceId,
    })
    if (!message || message.conversationId !== conversationId) {
      throw new ChatbotXException("Message not found")
    }
    if (
      message.messageType !== "incoming" ||
      message.type === "comment" ||
      !message.sourceId
    ) {
      throw new ChatbotXException("This message cannot be reacted to")
    }

    const contactInbox = await contactInboxService.findBy({
      where: { id: message.contactInboxId },
    })
    const integrations =
      await messengerIntegrationService.findByWorkspaceId(workspaceId)
    const integration = integrations.find(
      (candidate) => candidate.inboxId === contactInbox?.inboxId,
    )
    if (!(contactInbox && integration)) {
      throw new ChatbotXException(
        "Reactions are only available on a connected Messenger Page",
      )
    }

    try {
      await sendPageReaction(integration.auth as MessengerAuthValue, {
        recipientId: contactInbox.sourceId,
        messageId: message.sourceId,
        reaction: emoji,
      })
    } catch (error) {
      logger.warn({ err: error, messageId }, "Messenger rejected the reaction")
      throw new ChatbotXException(
        error instanceof Error
          ? error.message
          : "Facebook rejected the reaction",
      )
    }

    const { message: reactionRow } = await repository.createOrUpdate({
      id: createId(),
      conversationId,
      contactInboxId: contactInbox.id,
      workspaceId,
      senderType: "user",
      senderId: ctx.user.id,
      sourceId: pageReactionSourceId(
        message.sourceId,
        emoji ? "react" : "unreact",
      ),
      messageType: messageTypes.enum.activity,
      contentType: contentTypes.enum.text,
      text: emoji ? `Reacted ${emoji}` : "Removed a reaction",
      createdAt: new Date(),
    })

    await chatQueue
      .add(ChatJobAction.broadcastEvent, {
        type: ChatJobAction.broadcastEvent,
        data: {
          workspaceId,
          event: {
            eventType: RealtimeEventType.messageCreated,
            data: reactionRow,
          },
        },
      })
      .catch((error) => {
        logger.warn({ err: error }, "Unable to broadcast the reaction")
      })

    return { success: true, reaction: reactionRow }
  })
