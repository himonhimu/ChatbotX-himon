import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import {
  BackupNameError,
  isBackupName,
  listBackupFiles,
  newBackupName,
  resolveBackupPath,
} from "../src/backup/paths"
import { BackupUploadError, backupService } from "../src/backup/service"

let directory: string
const previous = process.env.BACKUP_DIR

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "backup-test-"))
  process.env.BACKUP_DIR = directory
})

afterEach(async () => {
  process.env.BACKUP_DIR = previous
  await rm(directory, { recursive: true, force: true })
})

describe("backup file names", () => {
  it("accepts generated names for their own kind only", () => {
    const database = newBackupName("database", new Date(2026, 11, 27, 9, 5, 3))
    expect(database).toBe("chatbotx-database-20261227-090503.jsonl.gz")
    expect(isBackupName("database", database)).toBe(true)
    expect(isBackupName("files", database)).toBe(false)
    expect(isBackupName("files", newBackupName("files"))).toBe(true)
  })

  it("rejects names that could leave the backup folder", async () => {
    for (const name of [
      "../secrets.jsonl.gz",
      "a/b.jsonl.gz",
      "..jsonl.gz",
      ".hidden.jsonl.gz",
      "a..b.jsonl.gz",
      ".jsonl.gz",
      "backup.jsonl.gz.partial",
      "",
    ]) {
      expect(isBackupName("database", name)).toBe(false)
      await expect(resolveBackupPath("database", name)).rejects.toBeInstanceOf(
        BackupNameError,
      )
    }
  })

  it("lists only finished backups of the requested kind, newest first", async () => {
    await writeFile(join(directory, "old.jsonl.gz"), "a")
    await writeFile(join(directory, "half.jsonl.gz.partial"), "b")
    await writeFile(join(directory, "files.tar"), "c")
    await new Promise((resolve) => setTimeout(resolve, 20))
    await writeFile(join(directory, "new.jsonl.gz"), "dd")

    const listed = await listBackupFiles("database")
    expect(listed.map((file) => file.name)).toEqual([
      "new.jsonl.gz",
      "old.jsonl.gz",
    ])
    expect(listed[0]?.size).toBe(2)
  })
})

describe("backup upload", () => {
  const bytes = (text: string) => new TextEncoder().encode(text)

  it("assembles pieces sent in order and publishes on the final one", async () => {
    const target = { kind: "database" as const, name: "up.jsonl.gz" }
    await backupService.appendUploadChunk({
      ...target,
      offset: 0,
      chunk: bytes("hello "),
      final: false,
    })
    expect(await listBackupFiles("database")).toEqual([])
    const result = await backupService.appendUploadChunk({
      ...target,
      offset: 6,
      chunk: bytes("world"),
      final: true,
    })

    expect(result.received).toBe(11)
    expect(await readFile(join(directory, "up.jsonl.gz"), "utf8")).toBe(
      "hello world",
    )
  })

  it("rejects a piece that does not continue where the file ends", async () => {
    const target = { kind: "files" as const, name: "up.tar" }
    await backupService.appendUploadChunk({
      ...target,
      offset: 0,
      chunk: bytes("abc"),
      final: false,
    })
    await expect(
      backupService.appendUploadChunk({
        ...target,
        offset: 10,
        chunk: bytes("x"),
        final: true,
      }),
    ).rejects.toBeInstanceOf(BackupUploadError)
  })

  it("restarts cleanly when the first piece is sent again", async () => {
    const target = { kind: "files" as const, name: "again.tar" }
    await backupService.appendUploadChunk({
      ...target,
      offset: 0,
      chunk: bytes("stale"),
      final: false,
    })
    await backupService.appendUploadChunk({
      ...target,
      offset: 0,
      chunk: bytes("fresh"),
      final: true,
    })
    expect(await readFile(join(directory, "again.tar"), "utf8")).toBe("fresh")
  })
})
