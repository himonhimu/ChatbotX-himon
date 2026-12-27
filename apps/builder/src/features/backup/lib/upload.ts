import type { BackupKind } from "@chatbotx.io/business/backup"

/** Extension each kind of backup file must carry. Mirrors the server's rule. */
export const BACKUP_FILE_EXTENSION: Record<BackupKind, string> = {
  database: ".jsonl.gz",
  files: ".tar",
}

/** Small enough for the proxy in front of the app; see the upload route. */
export const UPLOAD_CHUNK_BYTES = 5 * 1024 * 1024

const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/

export const hasBackupExtension = (kind: BackupKind, fileName: string) =>
  fileName.toLowerCase().endsWith(BACKUP_FILE_EXTENSION[kind])

/**
 * The name the upload is stored under: the original name when it is already
 * safe, otherwise a generated one. The server validates it again.
 */
export function uploadTargetName(
  kind: BackupKind,
  fileName: string,
  now = Date.now(),
): string {
  const extension = BACKUP_FILE_EXTENSION[kind]
  if (
    SAFE_NAME.test(fileName) &&
    !fileName.includes("..") &&
    fileName.endsWith(extension) &&
    fileName.length > extension.length
  ) {
    return fileName
  }
  return `uploaded-${kind}-${now}${extension}`
}

/** Byte ranges to send, in order. An empty file is one empty final piece. */
export function planUploadChunks(
  size: number,
  chunkBytes = UPLOAD_CHUNK_BYTES,
): { offset: number; end: number; final: boolean }[] {
  if (size <= 0) {
    return [{ offset: 0, end: 0, final: true }]
  }
  const chunks: { offset: number; end: number; final: boolean }[] = []
  for (let offset = 0; offset < size; offset += chunkBytes) {
    const end = Math.min(offset + chunkBytes, size)
    chunks.push({ offset, end, final: end === size })
  }
  return chunks
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`
  }
  const units = ["KB", "MB", "GB", "TB"]
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`
}
