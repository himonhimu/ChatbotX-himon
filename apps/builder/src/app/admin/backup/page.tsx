import { BackupRestorePanel } from "@/features/backup/components/backup-restore-panel"

// Gated to the platform admin by the `/admin` layout; the actions and routes
// behind the panel check again on their own.
export default function AdminBackupPage() {
  return <BackupRestorePanel />
}
