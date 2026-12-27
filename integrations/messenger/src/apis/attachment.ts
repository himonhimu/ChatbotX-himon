import type { FileType } from "@chatbotx.io/sdk"
import {
  type Context,
  guessFileTypeFromMimeType,
  type IncomingAttachment,
} from "@chatbotx.io/sdk"
import { createId } from "@chatbotx.io/utils"
import fetch from "cross-fetch"
import imageSize from "image-size"
import { rescue } from "../exception"
import { facebookAttachmentClient } from "../lib/http-client"
import { logger } from "../lib/logger"
import type {
  FacebookMessageAttachment,
  FacebookSendMessageResponse,
  MessengerAttachment,
  MessengerAuthValue,
} from "../schema"

export const uploadAttachment = (
  auth: MessengerAuthValue,
  url: string,
  type: FileType,
): Promise<FacebookSendMessageResponse> => {
  const endpoint = `${auth.metadata.version}/me/message_attachments`

  return rescue(endpoint, () =>
    facebookAttachmentClient.post<FacebookSendMessageResponse>(endpoint, {
      headers: {
        Authorization: `Bearer ${auth.tokens.accessToken}`,
      },
      json: {
        message: {
          attachment: {
            type,
            payload: {
              is_reusable: true,
              url,
            } as FacebookMessageAttachment["payload"],
          },
        },
      },
    }),
  )
}

/**
 * Messenger ships voice clips in an MP4 container, so the CDN labels them
 * `video/mp4`. Going by that alone files a voice message as a video and the
 * inbox renders an empty video player. The webhook's own attachment type is
 * the authority for audio; the mime type is relabelled to match so the
 * `<audio>` element is handed a type it accepts.
 */
export const resolveAttachmentKind = (
  attachmentType: MessengerAttachment["type"],
  contentType: string,
): { fileType: FileType; mimeType: string } => {
  if (attachmentType === "audio") {
    return {
      fileType: "audio",
      mimeType: contentType.startsWith("video/")
        ? contentType.replace("video/", "audio/")
        : contentType,
    }
  }
  return {
    fileType: guessFileTypeFromMimeType(contentType),
    mimeType: contentType,
  }
}

export const getMessageAttachmentEntity = async ({
  ctx,
  attachment,
}: {
  ctx: Context<MessengerAuthValue>
  attachment: MessengerAttachment
}): Promise<IncomingAttachment | undefined> => {
  if (!attachment.payload.url) {
    throw new Error("No attachment URL found")
  }
  const response = await fetch(attachment.payload.url as string, {
    headers: {
      Authorization: `Bearer ${ctx.auth.tokens.accessToken}`,
      "User-Agent": "node",
    },
  })
  if (!(response.ok && response.body)) {
    throw new Error(
      `Failed to download attachment (status ${response.status} ${response.statusText}): ${attachment.payload.url}`,
    )
  }

  const originPath = `${ctx.storagePrefix}/${createId()}`
  const bytes = await response.arrayBuffer()
  const { fileType, mimeType } = resolveAttachmentKind(
    attachment.type,
    response.headers.get("content-type") ?? "image/png",
  )

  await ctx.uploader?.putObject(originPath, Buffer.from(bytes), {
    ACL: "public-read",
    ContentType: mimeType,
  })

  const imageProperties: {
    width?: number
    height?: number
  } = {}
  if (mimeType.startsWith("image/")) {
    // Retrieve width / height
    try {
      const arrayBytes = new Uint8Array(bytes)
      const dimensions = imageSize(arrayBytes)
      imageProperties.width = dimensions.width
      imageProperties.height = dimensions.height
    } catch (error) {
      logger.warn(error, "Failed to read attachment image dimensions")
    }
  }

  return {
    sourceId: createId(),
    originPath,
    fileType,
    mimeType,
    size: Number.parseInt(response.headers.get("content-length") ?? "0", 10),
    ...imageProperties,
  }
}
