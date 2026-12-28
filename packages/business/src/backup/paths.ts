import { mkdir, readdir, rm, stat } from "node:fs/promises"
import { homedir } from "node:os"
import { join, resolve } from "node:path"

export const backupKinds = ["database", "files"] as const
export type BackupKind = (typeof backupKinds)[number]

export const BACKUP_EXTENSION: Record<BackupKind, string> = {
  database: ".jsonl.gz",
  files: ".tar",
}

/** Suffix of a file still being written (a running backup or upload). */
export const PARTIAL_SUFFIX = ".partial"

// No path separators, no leading dot: a name can never leave the backup folder.
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,150}$/

export class BackupNameError extends Error {
  constructor() {
    super("Invalid backup file name")
    this.name = "BackupNameError"
  }
}

export type BackupFile = {
  name: string
  size: number
  createdAt: Date
}

/**
 * Server folder holding backups. Override with `BACKUP_DIR`.
 *
 * The `turbopackIgnore` comments here and in `listBackupFiles` stop the
 * builder's production build from treating this runtime-only folder as project
 * files to trace — without them the whole repo is copied into the standalone
 * output.
 */
export const backupDirectory = (): string =>
  resolve(
    /* turbopackIgnore: true */ process.env.BACKUP_DIR ||
      join(homedir(), "chatbotx-backups"),
  )

export const isBackupName = (kind: BackupKind, name: string): boolean =>
  SAFE_NAME.test(name) &&
  !name.includes("..") &&
  name.endsWith(BACKUP_EXTENSION[kind]) &&
  name.length > BACKUP_EXTENSION[kind].length

export async function resolveBackupPath(
  kind: BackupKind,
  name: string,
): Promise<string> {
  if (!isBackupName(kind, name)) {
    throw new BackupNameError()
  }
  const directory = backupDirectory()
  await mkdir(directory, { recursive: true })
  return join(directory, name)
}

const pad = (value: number): string => String(value).padStart(2, "0")

export function newBackupName(kind: BackupKind, now = new Date()): string {
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
  return `chatbotx-${kind}-${stamp}${BACKUP_EXTENSION[kind]}`
}

export async function listBackupFiles(kind: BackupKind): Promise<BackupFile[]> {
  const directory = backupDirectory()
  await mkdir(directory, { recursive: true })
  const names = await readdir(/* turbopackIgnore: true */ directory)
  const files: BackupFile[] = []
  for (const name of names) {
    if (!isBackupName(kind, name)) {
      continue
    }
    const info = await stat(join(directory, name)).catch(() => null)
    if (info?.isFile()) {
      files.push({ name, size: info.size, createdAt: info.mtime })
    }
  }
  return files.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
}

export async function deleteBackupFile(
  kind: BackupKind,
  name: string,
): Promise<void> {
  await rm(await resolveBackupPath(kind, name), { force: true })
}
