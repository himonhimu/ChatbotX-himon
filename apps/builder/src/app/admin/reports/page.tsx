import { isSuperAdmin } from "@chatbotx.io/business"
import { notFound } from "next/navigation"
import { ReportsView } from "@/features/agent-reports/components/reports-view"
import { getCurrentUser } from "@/lib/auth/utils"

type AdminReportsPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export default async function AdminReportsPage({
  searchParams,
}: AdminReportsPageProps) {
  // The `/admin` layout already gates this; the page reads every workspace's
  // messages, so it checks again on its own.
  const user = await getCurrentUser()
  if (!(user && isSuperAdmin(user))) {
    return notFound()
  }

  return (
    <ReportsView basePath="/admin/reports" rawParams={await searchParams} />
  )
}
