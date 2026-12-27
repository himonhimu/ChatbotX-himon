// Messenger accepts voice clips as AAC in an MP4 container; it does not take
// WebM/Opus. Chrome (126+), Edge and Safari can record MP4 directly, so that
// is preferred. WebM stays as a last resort for browsers that offer nothing
// else — the clip still records, and the channel reports its own error if it
// refuses the format.
const PREFERRED_MIME_TYPES = [
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
  "audio/webm;codecs=opus",
  "audio/webm",
] as const

/** Hard stop: keeps a clip comfortably under the 5 MB attachment limit. */
export const MAX_VOICE_RECORDING_SECONDS = 180

export const pickVoiceMimeType = (
  isTypeSupported: (mimeType: string) => boolean,
): string | null =>
  PREFERRED_MIME_TYPES.find((mimeType) => isTypeSupported(mimeType)) ?? null

/** `audio/mp4;codecs=…` -> `{ type: "audio/mp4", extension: "m4a" }`. */
export const voiceFileFormat = (
  mimeType: string,
): { type: string; extension: string } => {
  const type = mimeType.split(";")[0].trim().toLowerCase()
  return { type, extension: type === "audio/mp4" ? "m4a" : "webm" }
}

export const buildVoiceFile = (
  chunks: BlobPart[],
  mimeType: string,
  now: Date = new Date(),
): File => {
  const { type, extension } = voiceFileFormat(mimeType)
  return new File(chunks, `voice-message-${now.getTime()}.${extension}`, {
    type,
    lastModified: now.getTime(),
  })
}

/** `75` -> `"1:15"`. */
export const formatRecordingTime = (seconds: number): string => {
  const safe = Math.max(0, Math.floor(seconds))
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`
}
