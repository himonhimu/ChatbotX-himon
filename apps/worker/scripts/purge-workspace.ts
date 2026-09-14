/**
 * Immediately delete a workspace and all of its data, including Meta
 * coexist history (contacts, conversations, messages, CoexistSyncRun).
 *
 * Same teardown as the hourly `purgeWorkspaces` cron, without the 24h
 * `scheduledDeletionAt` grace window. Disconnects Messenger / WhatsApp /
 * Instagram from Meta before deleting local rows.
 *
 * Usage:
 *   pnpm --filter worker purge:workspace -- --workspaceId <id> --confirm <id>
 *   pnpm --filter worker purge:workspace -- --workspaceId <id> --dry-run
 *
 * Requires local Postgres + Redis (see `.env` DATABASE_URL / Redis).
 */
import { workspaceService } from "@chatbotx.io/business"
import { distributedLock } from "@chatbotx.io/redis"
import { allIntegrations } from "../src/services/integrations"

const USAGE = `Immediately delete a workspace and its Meta-fetched inbox data.

Usage:
  pnpm --filter worker purge:workspace -- --workspaceId <id> --confirm <id>
  pnpm --filter worker purge:workspace -- --workspaceId <id> --dry-run

--confirm must equal --workspaceId. --dry-run prints the workspace and exits.`

const LOCK_KEY = "schedule:purge-workspaces"
const LOCK_TTL_SECONDS = 3 * 60 * 60
const LOCK_ACQUIRE_RETRY_SECONDS = 5

const readArg = (name: string): string | undefined => {
  const index = process.argv.indexOf(name)
  if (index === -1) {
    return
  }
  return process.argv[index + 1]
}

const main = async (): Promise<void> => {
  const workspaceId = readArg("--workspaceId")
  const confirm = readArg("--confirm")
  const dryRun = process.argv.includes("--dry-run")
  const help = process.argv.includes("--help")

  if (help || !workspaceId) {
    console.error(USAGE)
    process.exit(help ? 0 : 1)
  }

  const workspace = await workspaceService.findForAuth({ id: workspaceId })
  if (!workspace) {
    console.error(`Workspace ${workspaceId} was not found.`)
    process.exit(1)
  }

  console.log(`Workspace: ${workspace.name} (#${workspace.id})`)
  console.log(`Owner: ${workspace.ownerId}`)
  if (workspace.scheduledDeletionAt) {
    console.log(
      `Already scheduled for deletion at ${workspace.scheduledDeletionAt.toISOString()}`,
    )
  }

  if (dryRun) {
    console.log("Dry run — no changes written.")
    return
  }

  if (confirm !== workspaceId) {
    console.error(
      "Pass --confirm <workspaceId> matching --workspaceId to delete.",
    )
    process.exit(1)
  }

  const deleted = await distributedLock.runExclusive({
    key: LOCK_KEY,
    timeoutInSeconds: LOCK_TTL_SECONDS,
    retryTimeoutInSeconds: LOCK_ACQUIRE_RETRY_SECONDS,
    fn: async () =>
      await workspaceService.purgeNow({
        workspaceId,
        integrations: allIntegrations,
      }),
  })

  if (!deleted) {
    console.error(
      "Teardown failed. The workspace row was kept. Check application logs.",
    )
    process.exit(1)
  }

  console.log(
    "Workspace deleted, including Meta-fetched contacts, conversations, messages, and coexist sync runs.",
  )
}

try {
  await main()
} catch (error) {
  console.error(error)
  process.exit(1)
}
