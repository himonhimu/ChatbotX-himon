import { backupKinds } from "@chatbotx.io/business/backup"
import z from "zod"

export const backupKindSchema = z.enum(backupKinds)

export const backupTargetRequest = z.object({
  kind: backupKindSchema,
  name: z.string().min(1).max(160),
})

export const createBackupRequest = z.object({ kind: backupKindSchema })

export type BackupFileResource = {
  name: string
  size: number
  createdAt: string
}

export type BackupJobResource = {
  id: string
  kind: z.infer<typeof backupKindSchema>
  operation: "create" | "restore"
  name: string
  status: "running" | "succeeded" | "failed"
  done: number | null
  total: number | null
  errorCode: string | null
}

export type BackupOverview = {
  directory: string
  database: BackupFileResource[]
  files: BackupFileResource[]
  job: BackupJobResource | null
}
