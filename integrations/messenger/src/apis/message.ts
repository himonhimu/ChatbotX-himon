import { DEFAULT_API_VERSION } from "../constants"
import { rescue } from "../exception"
import { facebookGraphClient } from "../lib/http-client"
import type {
  FacebookSendMessageRequest,
  FacebookSendMessageResponse,
  MessengerAuthValue,
} from "../schema"

export const sendPageMessage = (
  auth: MessengerAuthValue,
  payload: FacebookSendMessageRequest,
): Promise<FacebookSendMessageResponse> => {
  const { version = DEFAULT_API_VERSION } = auth
  const endpoint = `${version}/me/messages`

  return rescue(endpoint, () =>
    facebookGraphClient.post<FacebookSendMessageResponse>(endpoint, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${auth.tokens.accessToken}`,
      },
      json: payload,
      retry: 0,
    }),
  )
}

/**
 * Reacts to (or clears the Page's reaction on) a message the contact sent.
 * `reaction` is the emoji itself — the Send API rejects names like "love" on
 * Messenger. Pass `null` to remove the reaction.
 */
export const sendPageReaction = (
  auth: MessengerAuthValue,
  props: { recipientId: string; messageId: string; reaction: string | null },
): Promise<{ recipient_id?: string }> => {
  const { version = DEFAULT_API_VERSION } = auth
  const endpoint = `${version}/me/messages`

  return rescue(endpoint, () =>
    facebookGraphClient.post<{ recipient_id?: string }>(endpoint, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${auth.tokens.accessToken}`,
      },
      json: {
        recipient: { id: props.recipientId },
        sender_action: props.reaction ? "react" : "unreact",
        payload: {
          message_id: props.messageId,
          ...(props.reaction ? { reaction: props.reaction } : {}),
        },
      },
      retry: 0,
    }),
  )
}
