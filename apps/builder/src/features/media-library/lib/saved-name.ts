const EXTENSION_BY_MIME: Record<string, string> = {
  "audio/mp4": "m4a",
  "audio/mpeg": "mp3",
  "audio/ogg": "ogg",
  "audio/webm": "webm",
  "audio/wav": "wav",
  "audio/aac": "aac",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/gif": "gif",
  "image/webp": "webp",
  "video/mp4": "mp4",
}

const HAS_EXTENSION = /\.[A-Za-z0-9]{2,5}$/
const pad = (value: number): string => String(value).padStart(2, "0")

/**
 * Name a saved chat attachment gets in the Media Library. A real file name is
 * kept; channel attachments usually have none, so one is built from the kind
 * of file and when the message was sent ("voice-2026-12-27-1130.m4a").
 */
export function savedAttachmentName(attachment: {
  name?: string | null
  fileType: string
  mimeType: string
  messageCreatedAt: Date
}): string {
  const given = attachment.name?.trim()
  if (given && HAS_EXTENSION.test(given)) {
    return given
  }
  const at = attachment.messageCreatedAt
  const stamp = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}-${pad(at.getHours())}${pad(at.getMinutes())}`
  const label = attachment.fileType === "audio" ? "voice" : attachment.fileType
  const mime = attachment.mimeType.split(";")[0]?.trim().toLowerCase() ?? ""
  const extension = EXTENSION_BY_MIME[mime] ?? mime.split("/")[1] ?? "bin"
  return `${given || label}-${stamp}.${extension}`
}
