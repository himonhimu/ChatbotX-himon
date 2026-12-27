import {
  BackupNameError,
  BackupUploadError,
  backupService,
  MAX_UPLOAD_CHUNK_BYTES,
} from "@chatbotx.io/business/backup"
import { getChildLogger } from "@chatbotx.io/logger"
import { type NextRequest, NextResponse } from "next/server"
import z from "zod"
import {
  isBackupOperator,
  isSameOriginRequest,
} from "@/features/backup/lib/authorize"
import { backupTargetRequest } from "@/features/backup/schema"

export const dynamic = "force-dynamic"

const logger = getChildLogger("BackupUpload")

const uploadQuery = backupTargetRequest.extend({
  offset: z.coerce.number().int().min(0),
  final: z.enum(["0", "1"]),
})

/**
 * Receives one piece of a backup file. The browser sends the file in order,
 * in pieces small enough for the request-size limits in front of this app.
 */
export async function POST(request: NextRequest) {
  if (!(await isBackupOperator())) {
    return NextResponse.json({ error: "Not found" }, { status: 404 })
  }
  if (!isSameOriginRequest(request)) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 })
  }
  const params = request.nextUrl.searchParams
  const query = uploadQuery.safeParse({
    kind: params.get("kind"),
    name: params.get("name"),
    offset: params.get("offset"),
    final: params.get("final"),
  })
  if (!query.success) {
    return NextResponse.json({ error: "invalidRequest" }, { status: 400 })
  }
  const declared = Number(request.headers.get("content-length") ?? 0)
  if (declared > MAX_UPLOAD_CHUNK_BYTES) {
    return NextResponse.json({ error: "tooLarge" }, { status: 413 })
  }

  try {
    const chunk = new Uint8Array(await request.arrayBuffer())
    const result = await backupService.appendUploadChunk({
      kind: query.data.kind,
      name: query.data.name,
      offset: query.data.offset,
      chunk,
      final: query.data.final === "1",
    })
    return NextResponse.json(result)
  } catch (err) {
    if (err instanceof BackupUploadError) {
      return NextResponse.json({ error: err.code }, { status: 409 })
    }
    if (err instanceof BackupNameError) {
      return NextResponse.json({ error: "invalidRequest" }, { status: 400 })
    }
    logger.error({ err }, "backup upload failed")
    return NextResponse.json({ error: "unknown" }, { status: 500 })
  }
}
