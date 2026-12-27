import { describe, expect, it } from "vitest"
import {
  formatBytes,
  hasBackupExtension,
  planUploadChunks,
  uploadTargetName,
} from "@/features/backup/lib/upload"

describe("planUploadChunks", () => {
  it("covers the whole file in order and marks only the last piece final", () => {
    const chunks = planUploadChunks(25, 10)
    expect(chunks).toEqual([
      { offset: 0, end: 10, final: false },
      { offset: 10, end: 20, final: false },
      { offset: 20, end: 25, final: true },
    ])
  })

  it("sends a file that fits in one piece as a single final piece", () => {
    expect(planUploadChunks(10, 10)).toEqual([
      { offset: 0, end: 10, final: true },
    ])
    expect(planUploadChunks(0, 10)).toEqual([
      { offset: 0, end: 0, final: true },
    ])
  })
})

describe("uploadTargetName", () => {
  it("keeps a safe original name", () => {
    expect(
      uploadTargetName(
        "database",
        "chatbotx-database-20261227-090503.jsonl.gz",
      ),
    ).toBe("chatbotx-database-20261227-090503.jsonl.gz")
  })

  it("replaces an unsafe name with a generated one", () => {
    expect(uploadTargetName("files", "my backup (1).tar", 42)).toBe(
      "uploaded-files-42.tar",
    )
    expect(uploadTargetName("files", "../x.tar", 42)).toBe(
      "uploaded-files-42.tar",
    )
  })
})

describe("hasBackupExtension", () => {
  it("matches each kind to its own extension", () => {
    expect(hasBackupExtension("database", "a.jsonl.gz")).toBe(true)
    expect(hasBackupExtension("database", "a.tar")).toBe(false)
    expect(hasBackupExtension("files", "A.TAR")).toBe(true)
  })
})

describe("formatBytes", () => {
  it("picks a readable unit", () => {
    expect(formatBytes(512)).toBe("512 B")
    expect(formatBytes(2_125_896)).toBe("2.0 MB")
    expect(formatBytes(1_219_091_456)).toBe("1.1 GB")
  })
})
