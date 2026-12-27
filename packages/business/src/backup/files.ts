import { createReadStream, createWriteStream } from "node:fs"
import { rename, rm } from "node:fs/promises"
import { pipeline } from "node:stream/promises"
import { uploader } from "@chatbotx.io/filesystem"
import { createUpload } from "@chatbotx.io/filesystem/node-upload"
import { extract, pack } from "tar-stream"
import type { BackupProgress } from "./database"
import { PARTIAL_SUFFIX } from "./paths"

export const FILES_BACKUP_FORMAT = "chatbotx-files-backup"
export const FILES_BACKUP_VERSION = 1
const MANIFEST_ENTRY = ".chatbotx-backup.json"
const CONTENT_TYPE_KEY = "CHATBOTX.contenttype"

export class FilesBackupError extends Error {
  readonly code = "invalidFormat"

  constructor(message: string) {
    super(message)
    this.name = "FilesBackupError"
  }
}

type StoredObject = { key: string; size: number }

async function listAllObjects(): Promise<StoredObject[]> {
  const objects: StoredObject[] = []
  let token: string | undefined
  do {
    const page = await uploader.listObjects("", { ContinuationToken: token })
    for (const item of page.Contents ?? []) {
      if (item.Key) {
        objects.push({ key: item.Key, size: item.Size ?? 0 })
      }
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined
  } while (token)
  return objects
}

/** Writes every object in the storage bucket into one tar archive. */
export async function createFilesBackup(
  path: string,
  onProgress: (progress: BackupProgress) => void,
): Promise<void> {
  const partial = `${path}${PARTIAL_SUFFIX}`
  const archive = pack()
  const written = pipeline(archive, createWriteStream(partial))
  // Surface a write failure through `written` only, never as an unhandled
  // rejection while entries are still being added.
  written.catch(() => undefined)
  try {
    const objects = await listAllObjects()
    const manifest = JSON.stringify({
      format: FILES_BACKUP_FORMAT,
      version: FILES_BACKUP_VERSION,
      createdAt: new Date().toISOString(),
      objects: objects.length,
    })
    archive.entry({ name: MANIFEST_ENTRY }, manifest)

    let done = 0
    for (const object of objects) {
      const { stream, contentLength, contentType } =
        await uploader.getObjectStream(object.key)
      const entry = archive.entry({
        name: object.key,
        size: contentLength ?? object.size,
        pax: contentType ? { [CONTENT_TYPE_KEY]: contentType } : undefined,
      })
      await pipeline(stream, entry)
      done += 1
      onProgress({ done, total: objects.length, label: object.key })
    }
    archive.finalize()
    await written
    await rename(partial, path)
  } catch (error) {
    archive.destroy()
    await rm(partial, { force: true })
    throw error
  }
}

/**
 * Uploads every file in the archive back into the storage bucket, overwriting
 * objects with the same path. Objects that are not in the archive are kept.
 */
export async function restoreFilesBackup(
  path: string,
  onProgress: (progress: BackupProgress) => void,
): Promise<void> {
  const reader = extract()
  const source = createReadStream(path)
  source.on("error", (error) => reader.destroy(error))
  source.pipe(reader)

  let total: number | null = null
  let done = 0
  let sawManifest = false
  try {
    for await (const entry of reader) {
      const { name, type, pax } = entry.header
      if (!sawManifest) {
        if (name !== MANIFEST_ENTRY) {
          throw new FilesBackupError("Not a ChatbotX files backup")
        }
        const chunks: Buffer[] = []
        for await (const chunk of entry) {
          chunks.push(chunk as Buffer)
        }
        const manifest = JSON.parse(Buffer.concat(chunks).toString("utf8")) as {
          format?: unknown
          version?: unknown
          objects?: unknown
        }
        if (
          manifest.format !== FILES_BACKUP_FORMAT ||
          manifest.version !== FILES_BACKUP_VERSION
        ) {
          throw new FilesBackupError("Not a ChatbotX files backup")
        }
        total = typeof manifest.objects === "number" ? manifest.objects : null
        sawManifest = true
        continue
      }
      if (type !== "file" || name.startsWith("/") || name.includes("..")) {
        entry.resume()
        continue
      }
      const upload = createUpload(name, {
        contentType: (pax as Record<string, string> | undefined)?.[
          CONTENT_TYPE_KEY
        ],
      })
      await Promise.all([pipeline(entry, upload.stream), upload.done])
      done += 1
      onProgress({ done, total, label: name })
    }
    if (!sawManifest) {
      throw new FilesBackupError("Not a ChatbotX files backup")
    }
    if (total !== null && done < total) {
      throw new FilesBackupError("The backup file is incomplete")
    }
  } finally {
    source.destroy()
    reader.destroy()
  }
}
