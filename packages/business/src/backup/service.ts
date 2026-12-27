import { createReadStream, type ReadStream } from "node:fs"
import { appendFile, rename, rm, stat } from "node:fs/promises"
import { createId } from "@chatbotx.io/utils"
import { logger } from "../logger"
import {
  type BackupProgress,
  createDatabaseBackup,
  restoreDatabaseBackup,
} from "./database"
import { createFilesBackup, restoreFilesBackup } from "./files"
import {
  type BackupFile,
  type BackupKind,
  deleteBackupFile,
  listBackupFiles,
  newBackupName,
  PARTIAL_SUFFIX,
  resolveBackupPath,
} from "./paths"

export type BackupOperation = "create" | "restore"

export type BackupJob = {
  id: string
  kind: BackupKind
  operation: BackupOperation
  name: string
  status: "running" | "succeeded" | "failed"
  progress: BackupProgress | null
  /** Stable error code for the UI; the raw message stays in the server log. */
  errorCode: string | null
  startedAt: Date
  finishedAt: Date | null
}

export class BackupBusyError extends Error {
  constructor() {
    super("Another backup or restore is already running")
    this.name = "BackupBusyError"
  }
}

export class BackupUploadError extends Error {
  readonly code: "offsetMismatch" | "tooLarge"

  constructor(code: BackupUploadError["code"]) {
    super(`Backup upload rejected: ${code}`)
    this.name = "BackupUploadError"
    this.code = code
  }
}

export const MAX_UPLOAD_CHUNK_BYTES = 8 * 1024 * 1024

// One job at a time for the whole process. Kept on `globalThis` so a dev
// hot-reload of this module does not forget a job that is still running.
const state = globalThis as typeof globalThis & {
  __chatbotxBackupJob?: BackupJob | null
}

const ERROR_CODE = /^[A-Za-z]+$/

const errorCodeOf = (error: unknown): string => {
  const code = (error as { code?: unknown } | null)?.code
  if (typeof code !== "string") {
    return "unknown"
  }
  // zlib reports a cut-short or corrupted archive with `Z_*` codes.
  if (code.startsWith("Z_")) {
    return "truncated"
  }
  return ERROR_CODE.test(code) ? code : "unknown"
}

function startJob(
  kind: BackupKind,
  operation: BackupOperation,
  name: string,
  run: (onProgress: (progress: BackupProgress) => void) => Promise<void>,
): BackupJob {
  if (state.__chatbotxBackupJob?.status === "running") {
    throw new BackupBusyError()
  }
  const job: BackupJob = {
    id: createId(),
    kind,
    operation,
    name,
    status: "running",
    progress: null,
    errorCode: null,
    startedAt: new Date(),
    finishedAt: null,
  }
  state.__chatbotxBackupJob = job
  logger.info({ kind, operation, name }, "backup: job started")
  run((progress) => {
    job.progress = progress
  })
    .then(() => {
      job.status = "succeeded"
      logger.info({ kind, operation, name }, "backup: job finished")
    })
    .catch((err: unknown) => {
      job.status = "failed"
      job.errorCode = errorCodeOf(err)
      logger.error({ err, kind, operation, name }, "backup: job failed")
    })
    .finally(() => {
      job.finishedAt = new Date()
    })
  return job
}

class BackupService {
  getJob(): BackupJob | null {
    return state.__chatbotxBackupJob ?? null
  }

  async list(kind: BackupKind): Promise<BackupFile[]> {
    return await listBackupFiles(kind)
  }

  async startCreate(kind: BackupKind): Promise<BackupJob> {
    const name = newBackupName(kind)
    const path = await resolveBackupPath(kind, name)
    return startJob(kind, "create", name, (onProgress) =>
      kind === "database"
        ? createDatabaseBackup(path, onProgress)
        : createFilesBackup(path, onProgress),
    )
  }

  async startRestore(kind: BackupKind, name: string): Promise<BackupJob> {
    const path = await resolveBackupPath(kind, name)
    await stat(path)
    return startJob(kind, "restore", name, (onProgress) =>
      kind === "database"
        ? restoreDatabaseBackup(path, onProgress)
        : restoreFilesBackup(path, onProgress),
    )
  }

  async remove(kind: BackupKind, name: string): Promise<void> {
    const job = this.getJob()
    if (job?.status === "running" && job.name === name) {
      throw new BackupBusyError()
    }
    await deleteBackupFile(kind, name)
  }

  async openDownload(
    kind: BackupKind,
    name: string,
  ): Promise<{ stream: ReadStream; size: number }> {
    const path = await resolveBackupPath(kind, name)
    const info = await stat(path)
    return { stream: createReadStream(path), size: info.size }
  }

  /**
   * Appends one piece of an uploaded backup. The caller sends the pieces in
   * order; `offset` must equal what is already on disk, so a retried or
   * out-of-order piece is rejected instead of corrupting the file.
   */
  async appendUploadChunk(props: {
    kind: BackupKind
    name: string
    offset: number
    chunk: Uint8Array
    final: boolean
  }): Promise<{ received: number }> {
    const { kind, name, offset, chunk, final } = props
    if (chunk.byteLength > MAX_UPLOAD_CHUNK_BYTES) {
      throw new BackupUploadError("tooLarge")
    }
    const path = await resolveBackupPath(kind, name)
    const partial = `${path}${PARTIAL_SUFFIX}`
    if (offset === 0) {
      await rm(partial, { force: true })
    }
    const current = await stat(partial)
      .then((info) => info.size)
      .catch(() => 0)
    if (current !== offset) {
      throw new BackupUploadError("offsetMismatch")
    }
    await appendFile(partial, chunk)
    const received = offset + chunk.byteLength
    if (final) {
      await rename(partial, path)
    }
    return { received }
  }
}

export const backupService = new BackupService()
