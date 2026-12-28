import { ReportsView } from "@/features/agent-reports/components/reports-view"
import { resolveGuardedWorkspaceId } from "@/lib/auth/require-workspace-permission"

type WorkspaceReportsPageProps = {
  params: Promise<{ workspaceId: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function WorkspaceReportsPage({
  params,
  searchParams,
}: WorkspaceReportsPageProps) {
  // Super Admins, or members given the "View reports" permission. The report
  // is limited to this workspace's messages.
  const workspaceId = await resolveGuardedWorkspaceId(params, "reports")

  return (
    <div className="p-4 sm:p-6">
      <ReportsView
        basePath={`/space/${workspaceId}/reports`}
        rawParams={await searchParams}
        workspaceId={workspaceId}
      />
    </div>
  )
}
