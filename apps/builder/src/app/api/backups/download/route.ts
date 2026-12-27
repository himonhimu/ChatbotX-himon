import { Readable } from "node:stream"
import { backupService } from "@chatbotx.io/business/backup"
import { type NextRequest, NextResponse } from "next/server"
import { isBackupOperator } from "@/features/backup/lib/authorize"
import { backupTargetRequest } from "@/features/backup/schema"

export const dynamic = "force-dynamic"

export async function GET(request: NextRequest) {
  if (!(await isBackupOperator())) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
  const target = backupTargetRequest.safeParse({
    kind: request.nextUrl.searchParams.get("kind"),
    name: request.nextUrl.searchParams.get("name"),
  })
  if (!target.success) {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 })
  }

  try {
    const { stream, size } = await backupService.openDownload(
      target.data.kind,
      target.data.name,
    )
    return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
      headers: {
        "Cache-Control": "no-store",
        "Content-Disposition": `attachment; filename="${target.data.name}"`,
        "Content-Length": String(size),
        "Content-Type": "application/octet-stream",
      },
    })
  } catch {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
}
