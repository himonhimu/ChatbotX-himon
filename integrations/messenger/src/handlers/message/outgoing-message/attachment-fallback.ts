import type { FileType } from "@chatbotx.io/sdk"
import { logger } from "../../../lib/logger"
import type {
  FacebookMessage,
  FacebookMessageAttachment,
  FacebookSendMessageResponse,
} from "../../../schema"

// How Meta says its servers could not download the file from the link:
// "Timeout while uploading the message attachment", "Upload failed" and
// "Upload attachment failure".
const ATTACHMENT_FETCH_SUBCODES = new Set([2_018_386, 2_018_007, 2_018_047])
const ATTACHMENT_FETCH_TIMEOUT_TEXT = "Timeout while uploading the message"
// The Send API answers only after Meta has the file, so a slow download also
// shows up as this client giving up on the request. On the live server none
// of the sends that ended this way was delivered.
const REQUEST_TIMEOUT_TEXT = "Request timed out"

const DOWNLOAD_TIMEOUT_MS = 30_000
// Meta's limit for one uploaded attachment.
const MAX_UPLOAD_BYTES = 25 * 1024 * 1024

type LinkedAttachment = { type: FileType; url: string }

export function isAttachmentFetchTimeout(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false
  }
  const subCode = (error as { subCode?: unknown }).subCode
  return (
    ATTACHMENT_FETCH_SUBCODES.has(Number(subCode)) ||
    error.message.includes(ATTACHMENT_FETCH_TIMEOUT_TEXT) ||
    error.message.startsWith(REQUEST_TIMEOUT_TEXT)
  )
}

/** The files a message hands Meta as links; templates and saved ids are not. */
export function linkedAttachments(
  message: FacebookMessage,
): LinkedAttachment[] {
  const all: FacebookMessageAttachment[] = [
    ...(message.attachment ? [message.attachment] : []),
    ...(message.attachments ?? []),
  ]
  const linked: LinkedAttachment[] = []
  for (const attachment of all) {
    if (attachment.type === "template" || !attachment.payload.url) {
      return []
    }
    linked.push({ type: attachment.type, url: attachment.payload.url })
  }
  return linked
}

/** Reads a file this server can reach, for pushing it to Meta itself. */
export async function downloadAttachment(
  url: string,
): Promise<{ bytes: ArrayBuffer; mimeType: string; name: string }> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
  })
  if (!response.ok) {
    throw new Error(`Attachment download answered ${response.status}`)
  }
  const bytes = await response.arrayBuffer()
  if (bytes.byteLength === 0 || bytes.byteLength > MAX_UPLOAD_BYTES) {
    throw new Error(
      `Attachment of ${bytes.byteLength} bytes cannot be uploaded`,
    )
  }
  const name = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "")
  return {
    bytes,
    mimeType:
      response.headers.get("content-type")?.split(";")[0]?.trim() ||
      "application/octet-stream",
    name: name || "file",
  }
}

/**
 * Sends a message; when Meta could not download its files in time, pushes the
 * files to Meta from here and sends them by id instead.
 *
 * Every file is uploaded before anything is sent, so a failed upload leaves
 * nothing half delivered. By id each file is its own message: several
 * pictures arrive one after another instead of as one group. Quick replies
 * stay on the last one. If the upload itself fails, the first error stands.
 */
export async function sendWithAttachmentFallback(input: {
  message: FacebookMessage
  send: (message: FacebookMessage) => Promise<FacebookSendMessageResponse>
  upload: (attachment: LinkedAttachment) => Promise<string>
}): Promise<FacebookSendMessageResponse[]> {
  const { message, send, upload } = input
  try {
    return [await send(message)]
  } catch (error) {
    const linked = linkedAttachments(message)
    if (!(isAttachmentFetchTimeout(error) && linked.length > 0)) {
      throw error
    }
    let attachmentIds: string[]
    try {
      attachmentIds = []
      for (const attachment of linked) {
        attachmentIds.push(await upload(attachment))
      }
    } catch (uploadError) {
      logger.warn(
        { err: uploadError },
        "Could not push the attachment to Meta after its download timed out",
      )
      throw error
    }
    logger.info(
      { files: linked.length },
      "Meta timed out downloading the attachment; sent it by upload instead",
    )
    const {
      attachment: _one,
      attachments: _many,
      quick_replies,
      ...rest
    } = message
    const responses: FacebookSendMessageResponse[] = []
    for (const [index, attachmentId] of attachmentIds.entries()) {
      const isLast = index === attachmentIds.length - 1
      responses.push(
        await send({
          ...rest,
          attachment: {
            type: linked[index].type,
            payload: { attachment_id: attachmentId },
          },
          ...(isLast && quick_replies ? { quick_replies } : {}),
        }),
      )
    }
    return responses
  }
}
