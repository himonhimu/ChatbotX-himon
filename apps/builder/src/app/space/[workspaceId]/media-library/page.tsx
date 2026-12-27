import { getIdFromParams } from "@chatbotx.io/utils"
import { notFound } from "next/navigation"
import { FullBleed } from "@/components/full-bleed"
import { MediaLibraryScreen } from "@/features/media-library/components/media-library-screen"
import { requireContactsAccess } from "@/lib/auth/require-workspace-permission"

type MediaLibraryPageProps = {
  params: Promise<{ workspaceId: string }>
}

export default async function MediaLibraryPage({
  params,
}: MediaLibraryPageProps) {
  const workspaceId = getIdFromParams(await params, "workspaceId")
  if (!workspaceId) {
    return notFound()
  }

  // Same rule as the inbox, where the library is picked from.
  await requireContactsAccess(workspaceId)

  return (
    <FullBleed>
      <MediaLibraryScreen workspaceId={workspaceId} />
    </FullBleed>
  )
}
