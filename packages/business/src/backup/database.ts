import { once } from "node:events"
import { createReadStream, createWriteStream } from "node:fs"
import { rename, rm } from "node:fs/promises"
import { StringDecoder } from "node:string_decoder"
import { createGunzip, createGzip } from "node:zlib"
import {
  type DatabaseBackupProgress,
  exportDatabase,
  importDatabase,
  refreshContinuousAggregates,
} from "@chatbotx.io/database/repositories"
import { cacheConnections } from "@chatbotx.io/redis"
import { logger } from "../logger"
import { PARTIAL_SUFFIX } from "./paths"

export type BackupProgress = {
  done: number
  total: number | null
  label: string
}

const toProgress = (progress: DatabaseBackupProgress): BackupProgress => ({
  done: progress.tablesDone,
  total: progress.tablesTotal,
  label: progress.table,
})

export async function createDatabaseBackup(
  path: string,
  onProgress: (progress: BackupProgress) => void,
): Promise<void> {
  const partial = `${path}${PARTIAL_SUFFIX}`
  const gzip = createGzip()
  const file = createWriteStream(partial)
  gzip.pipe(file)
  const finished = Promise.all([once(file, "finish"), once(gzip, "end")])
  try {
    await exportDatabase(
      async (line) => {
        if (!gzip.write(`${line}\n`)) {
          await once(gzip, "drain")
        }
      },
      (progress) => onProgress(toProgress(progress)),
    )
    gzip.end()
    gzip.resume()
    await finished
    await rename(partial, path)
  } catch (error) {
    gzip.destroy()
    file.destroy()
    await rm(partial, { force: true })
    throw error
  }
}

/**
 * `withCache` entries and their tag sets describe the rows that were just
 * replaced. Only those two namespaces are cleared — the same Redis may also
 * hold the job queues.
 */
async function clearRowCaches(): Promise<void> {
  const redis = await cacheConnections.useExisting()
  for (const match of ["sj:*", "tags:*"]) {
    let cursor = "0"
    do {
      const [next, keys] = await redis.scan(
        cursor,
        "MATCH",
        match,
        "COUNT",
        500,
      )
      cursor = next
      if (keys.length > 0) {
        await redis.del(...keys)
      }
    } while (cursor !== "0")
  }
}

/**
 * Splits a byte stream into lines. A plain async generator rather than
 * `readline`: readline starts emitting as soon as it is created and drops
 * lines read before the consumer begins iterating, and the importer awaits
 * several queries first.
 */
async function* readLines(
  input: AsyncIterable<Buffer>,
): AsyncGenerator<string> {
  const decoder = new StringDecoder("utf8")
  let rest = ""
  for await (const chunk of input) {
    const parts = (rest + decoder.write(chunk)).split("\n")
    rest = parts.pop() ?? ""
    yield* parts
  }
  rest += decoder.end()
  if (rest) {
    yield rest
  }
}

export async function restoreDatabaseBackup(
  path: string,
  onProgress: (progress: BackupProgress) => void,
): Promise<void> {
  const source = createReadStream(path)
  const gunzip = createGunzip()
  source.on("error", (error) => gunzip.destroy(error))
  try {
    await importDatabase(readLines(source.pipe(gunzip)), (progress) =>
      onProgress(toProgress(progress)),
    )
  } finally {
    source.destroy()
    gunzip.destroy()
  }

  // The data is committed; what follows is tidy-up that must not turn a
  // successful restore into a reported failure.
  try {
    await clearRowCaches()
  } catch (err) {
    logger.warn({ err }, "backup: cache clear after restore failed")
  }
  try {
    const failed = await refreshContinuousAggregates()
    if (failed.length > 0) {
      logger.warn({ failed }, "backup: analytics refresh after restore failed")
    }
  } catch (err) {
    logger.warn({ err }, "backup: analytics refresh after restore failed")
  }
}
