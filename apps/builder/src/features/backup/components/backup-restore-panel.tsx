"use client"

import type { BackupKind } from "@chatbotx.io/business/backup"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@chatbotx.io/ui/components/ui/alert-dialog"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import {
  DatabaseIcon,
  DownloadIcon,
  FolderArchiveIcon,
  Loader2Icon,
  PlusIcon,
  RotateCcwIcon,
  Trash2Icon,
  UploadIcon,
} from "lucide-react"
import { useFormatter, useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useCallback, useEffect, useRef, useState } from "react"
import { toast } from "sonner"
import {
  createBackupAction,
  deleteBackupAction,
  getBackupOverviewAction,
  restoreBackupAction,
} from "../actions/backup.actions"
import {
  BACKUP_FILE_EXTENSION,
  formatBytes,
  hasBackupExtension,
  planUploadChunks,
  uploadTargetName,
} from "../lib/upload"
import type {
  BackupFileResource,
  BackupJobResource,
  BackupOverview,
} from "../schema"

const POLL_INTERVAL_MS = 1500
const KNOWN_ERRORS = [
  "invalidFormat",
  "schemaMismatch",
  "truncated",
  "unknownTable",
  "offsetMismatch",
  "tooLarge",
] as const

type PendingConfirm = {
  action: "restore" | "delete"
  kind: BackupKind
  name: string
}

const errorKey = (code: string | null | undefined) =>
  `backup.errors.${
    (KNOWN_ERRORS as readonly string[]).includes(code ?? "") ? code : "unknown"
  }` as "backup.errors.unknown"

export function BackupRestorePanel() {
  const t = useTranslations()
  const [overview, setOverview] = useState<BackupOverview | null>(null)
  const [confirm, setConfirm] = useState<PendingConfirm | null>(null)
  const [upload, setUpload] = useState<{
    kind: BackupKind
    percent: number
  } | null>(null)
  // The job whose end has already been announced, so a toast fires once.
  const announcedJob = useRef<string | null>(null)

  const applyOverview = useCallback(
    (next: BackupOverview | undefined) => {
      if (!next) {
        return
      }
      setOverview(next)
      const job = next.job
      if (!job || job.status === "running" || announcedJob.current === job.id) {
        return
      }
      announcedJob.current = job.id
      if (job.status === "succeeded") {
        toast.success(
          t(job.operation === "create" ? "backup.created" : "backup.restored"),
        )
      } else {
        toast.error(t(errorKey(job.errorCode)))
      }
    },
    [t],
  )

  const onActionError = useCallback(() => {
    toast.error(t("backup.errors.unknown"))
  }, [t])

  const { execute: refresh } = useAction(getBackupOverviewAction, {
    onSuccess: ({ data }) => applyOverview(data),
  })
  const { execute: create, isExecuting: isCreating } = useAction(
    createBackupAction,
    { onSuccess: ({ data }) => applyOverview(data), onError: onActionError },
  )
  const { execute: restore, isExecuting: isRestoring } = useAction(
    restoreBackupAction,
    { onSuccess: ({ data }) => applyOverview(data), onError: onActionError },
  )
  const { execute: remove, isExecuting: isRemoving } = useAction(
    deleteBackupAction,
    {
      onSuccess: ({ data }) => {
        applyOverview(data)
        toast.success(t("backup.deleted"))
      },
      onError: onActionError,
    },
  )

  // A job that finished before this page opened is old news: remember it
  // without announcing it.
  const { execute: loadInitial } = useAction(getBackupOverviewAction, {
    onSuccess: ({ data }) => {
      if (data?.job && data.job.status !== "running") {
        announcedJob.current = data.job.id
      }
      applyOverview(data)
    },
  })

  // biome-ignore lint/correctness/useExhaustiveDependencies: load once on mount
  useEffect(() => {
    loadInitial()
  }, [])

  const isJobRunning = overview?.job?.status === "running"
  useEffect(() => {
    if (!isJobRunning) {
      return
    }
    const timer = setInterval(() => refresh(), POLL_INTERVAL_MS)
    return () => clearInterval(timer)
  }, [isJobRunning, refresh])

  const uploadBackup = async (kind: BackupKind, file: File) => {
    if (!hasBackupExtension(kind, file.name)) {
      toast.error(
        t("backup.errors.wrongFileType", {
          extension: BACKUP_FILE_EXTENSION[kind],
        }),
      )
      return
    }
    const name = uploadTargetName(kind, file.name)
    setUpload({ kind, percent: 0 })
    try {
      for (const chunk of planUploadChunks(file.size)) {
        const query = new URLSearchParams({
          kind,
          name,
          offset: String(chunk.offset),
          final: chunk.final ? "1" : "0",
        })
        const response = await fetch(`/api/backups/upload?${query}`, {
          method: "POST",
          headers: { "Content-Type": "application/octet-stream" },
          body: file.slice(chunk.offset, chunk.end),
        })
        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as {
            error?: string
          } | null
          throw new Error(body?.error ?? "unknown")
        }
        setUpload({
          kind,
          percent: file.size ? Math.round((chunk.end / file.size) * 100) : 100,
        })
      }
      toast.success(t("backup.uploaded"))
      refresh()
    } catch (error) {
      toast.error(t(errorKey(error instanceof Error ? error.message : null)))
    } finally {
      setUpload(null)
    }
  }

  const isBusy =
    isJobRunning || isCreating || isRestoring || isRemoving || upload !== null

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader>
          <CardTitle>{t("backup.title")}</CardTitle>
          <CardDescription>
            {t("backup.description", {
              directory: overview?.directory ?? "…",
            })}
          </CardDescription>
        </CardHeader>
      </Card>

      {(["database", "files"] as const).map((kind) => (
        <BackupSection
          backups={overview?.[kind] ?? null}
          isBusy={isBusy}
          job={overview?.job?.kind === kind ? overview.job : null}
          key={kind}
          kind={kind}
          onCreate={() => create({ kind })}
          onDelete={(name) => setConfirm({ action: "delete", kind, name })}
          onRestore={(name) => setConfirm({ action: "restore", kind, name })}
          onUpload={(file) => uploadBackup(kind, file)}
          uploadPercent={upload?.kind === kind ? upload.percent : null}
        />
      ))}

      <AlertDialog
        onOpenChange={(open) => {
          if (!open) {
            setConfirm(null)
          }
        }}
        open={confirm !== null}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm?.action === "delete"
                ? t("backup.deleteConfirmTitle")
                : t("backup.restoreConfirmTitle")}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm && t(confirmMessageKey(confirm), { name: confirm.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("actions.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!confirm) {
                  return
                }
                const target = { kind: confirm.kind, name: confirm.name }
                if (confirm.action === "delete") {
                  remove(target)
                } else {
                  restore(target)
                }
                setConfirm(null)
              }}
            >
              {confirm?.action === "delete"
                ? t("actions.delete")
                : t("actions.restore")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function confirmMessageKey(confirm: PendingConfirm) {
  if (confirm.action === "delete") {
    return "backup.deleteConfirm" as const
  }
  return confirm.kind === "database"
    ? ("backup.restoreDatabaseWarning" as const)
    : ("backup.restoreFilesWarning" as const)
}

function BackupSection({
  backups,
  isBusy,
  job,
  kind,
  onCreate,
  onDelete,
  onRestore,
  onUpload,
  uploadPercent,
}: {
  backups: BackupFileResource[] | null
  isBusy: boolean
  job: BackupJobResource | null
  kind: BackupKind
  onCreate: () => void
  onDelete: (name: string) => void
  onRestore: (name: string) => void
  onUpload: (file: File) => void
  uploadPercent: number | null
}) {
  const t = useTranslations()
  const format = useFormatter()
  const fileInput = useRef<HTMLInputElement>(null)
  const Icon = kind === "database" ? DatabaseIcon : FolderArchiveIcon
  const runningJob = job?.status === "running" ? job : null

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Icon aria-hidden="true" className="size-4" />
          {t(`backup.${kind}.title`)}
        </CardTitle>
        <CardDescription>{t(`backup.${kind}.description`)}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <Button disabled={isBusy} onClick={onCreate} size="sm">
            <PlusIcon />
            {t("backup.create")}
          </Button>
          <Button
            disabled={isBusy}
            onClick={() => fileInput.current?.click()}
            size="sm"
            variant="outline"
          >
            <UploadIcon />
            {t("backup.upload")}
          </Button>
          <input
            accept={BACKUP_FILE_EXTENSION[kind]}
            className="hidden"
            onChange={(event) => {
              const file = event.target.files?.[0]
              event.target.value = ""
              if (file) {
                onUpload(file)
              }
            }}
            ref={fileInput}
            type="file"
          />
          {runningJob && (
            <span
              aria-live="polite"
              className="flex items-center gap-2 text-muted-foreground text-sm"
            >
              <Loader2Icon className="size-4 animate-spin" />
              {t(`backup.running.${runningJob.operation}`)}
              {runningJob.total
                ? ` ${t("backup.progress", {
                    done: runningJob.done ?? 0,
                    total: runningJob.total,
                  })}`
                : ""}
            </span>
          )}
          {uploadPercent !== null && (
            <span
              aria-live="polite"
              className="flex items-center gap-2 text-muted-foreground text-sm"
            >
              <Loader2Icon className="size-4 animate-spin" />
              {t("backup.uploading", { percent: uploadPercent })}
            </span>
          )}
        </div>

        {backups === null && (
          <Loader2Icon className="size-4 animate-spin text-muted-foreground" />
        )}
        {backups?.length === 0 && (
          <p className="text-muted-foreground text-sm">{t("backup.empty")}</p>
        )}
        {backups && backups.length > 0 && (
          <ul className="divide-y rounded-md border">
            {backups.map((backup) => (
              <li
                className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
                key={backup.name}
              >
                <div className="min-w-0">
                  <div className="truncate font-medium text-sm">
                    {backup.name}
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {format.dateTime(new Date(backup.createdAt), {
                      dateStyle: "medium",
                      timeStyle: "short",
                    })}
                    {" · "}
                    {formatBytes(backup.size)}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    nativeButton={false}
                    render={
                      // biome-ignore lint/a11y/useAnchorContent: Button supplies the content
                      <a
                        download
                        href={`/api/backups/download?${new URLSearchParams({ kind, name: backup.name })}`}
                      />
                    }
                    size="sm"
                    variant="ghost"
                  >
                    <DownloadIcon />
                    {t("actions.download")}
                  </Button>
                  <Button
                    disabled={isBusy}
                    onClick={() => onRestore(backup.name)}
                    size="sm"
                    variant="ghost"
                  >
                    <RotateCcwIcon />
                    {t("actions.restore")}
                  </Button>
                  <Button
                    aria-label={t("actions.delete")}
                    disabled={isBusy}
                    onClick={() => onDelete(backup.name)}
                    size="icon"
                    variant="ghost"
                  >
                    <Trash2Icon />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
