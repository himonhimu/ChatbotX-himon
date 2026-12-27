import { notFound } from "next/navigation"
import { BackupRestorePanel } from "@/features/backup/components/backup-restore-panel"
import { isBackupOperator } from "@/features/backup/lib/authorize"

export default async function BackupPage() {
  // Platform operator only — see `isBackupOperator`.
  if (!(await isBackupOperator())) {
    return notFound()
  }

  return (
    <div className="mt-4">
      <BackupRestorePanel />
    </div>
  )
}
