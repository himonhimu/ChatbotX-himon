"use server"

import {
  type BackupFile,
  type BackupJob,
  backupDirectory,
  backupService,
} from "@chatbotx.io/business/backup"
import { superAdminActionClient } from "@/lib/safe-action"
import {
  type BackupFileResource,
  type BackupJobResource,
  type BackupOverview,
  backupTargetRequest,
  createBackupRequest,
} from "../schema"

const toFile = (file: BackupFile): BackupFileResource => ({
  name: file.name,
  size: file.size,
  createdAt: file.createdAt.toISOString(),
})

const toJob = (job: BackupJob | null): BackupJobResource | null =>
  job
    ? {
        id: job.id,
        kind: job.kind,
        operation: job.operation,
        name: job.name,
        status: job.status,
        done: job.progress?.done ?? null,
        total: job.progress?.total ?? null,
        errorCode: job.errorCode,
      }
    : null

const loadOverview = async (): Promise<BackupOverview> => {
  const [database, files] = await Promise.all([
    backupService.list("database"),
    backupService.list("files"),
  ])
  return {
    directory: backupDirectory(),
    database: database.map(toFile),
    files: files.map(toFile),
    job: toJob(backupService.getJob()),
  }
}

// Every action here is gated by `superAdminActionClient`: backups span all
// tenants, so a workspace-level permission must never be enough.

export const getBackupOverviewAction = superAdminActionClient.action(
  async () => await loadOverview(),
)

export const createBackupAction = superAdminActionClient
  .inputSchema(createBackupRequest)
  .action(async ({ parsedInput }) => {
    await backupService.startCreate(parsedInput.kind)
    return await loadOverview()
  })

export const restoreBackupAction = superAdminActionClient
  .inputSchema(backupTargetRequest)
  .action(async ({ parsedInput }) => {
    await backupService.startRestore(parsedInput.kind, parsedInput.name)
    return await loadOverview()
  })

export const deleteBackupAction = superAdminActionClient
  .inputSchema(backupTargetRequest)
  .action(async ({ parsedInput }) => {
    await backupService.remove(parsedInput.kind, parsedInput.name)
    return await loadOverview()
  })
