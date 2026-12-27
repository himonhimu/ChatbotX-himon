const EXTENSION = /\.[A-Za-z0-9]{1,8}$/

export const MAX_MEDIA_FILE_NAME_LENGTH = 255

/**
 * Name a Media Library file gets when renamed. The original extension is kept
 * when the new name drops it ("voice.m4a" → "greeting" becomes
 * "greeting.m4a"), so a renamed file is still recognisable to the channel it
 * is later sent on. Returns null when nothing usable was typed.
 */
export function resolveRenamedFileName(
  currentName: string,
  requestedName: string,
): string | null {
  const next = requestedName.trim()
  if (!next) {
    return null
  }

  const extension = currentName.match(EXTENSION)?.[0] ?? ""
  if (!extension || next.toLowerCase().endsWith(extension.toLowerCase())) {
    return next.slice(0, MAX_MEDIA_FILE_NAME_LENGTH)
  }

  const base = next.slice(0, MAX_MEDIA_FILE_NAME_LENGTH - extension.length)
  return `${base}${extension}`
}
