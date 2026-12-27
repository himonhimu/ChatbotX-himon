import type { PoolClient } from "pg"
import { db } from "../../client"

/**
 * Raw, whole-database export/import used by the instance backup feature.
 *
 * The format is line based so it streams in both directions:
 *   - a control line starts with `#` and carries a JSON object
 *   - every other line is one row, exactly as `row_to_json` rendered it
 *
 * Rows are never parsed in JavaScript: Postgres writes them and Postgres reads
 * them back (`json_populate_recordset`), so bigint, numeric, timestamp,
 * jsonb, array, enum and vector values round-trip without a lossy detour
 * through JS numbers or Dates.
 */

export const DATABASE_BACKUP_FORMAT = "chatbotx-database-backup"
export const DATABASE_BACKUP_VERSION = 1
const CONTROL_PREFIX = "#"
const FETCH_SIZE = 2000
const INSERT_BATCH_ROWS = 500
const INSERT_BATCH_BYTES = 2 * 1024 * 1024
const LOCK_TIMEOUT = "60s"

export type DatabaseBackupMigrationState = {
  count: number
  lastHash: string | null
}

export type DatabaseBackupHeader = {
  format: typeof DATABASE_BACKUP_FORMAT
  version: number
  createdAt: string
  migrations: DatabaseBackupMigrationState
  tables: number
}

export type DatabaseBackupProgress = {
  table: string
  tablesDone: number
  tablesTotal: number
  rows: number
}

export class DatabaseBackupError extends Error {
  readonly code:
    | "invalidFormat"
    | "schemaMismatch"
    | "truncated"
    | "unknownTable"

  constructor(code: DatabaseBackupError["code"], message: string) {
    super(message)
    this.name = "DatabaseBackupError"
    this.code = code
  }
}

const quoteIdent = (name: string): string => `"${name.replaceAll('"', '""')}"`
const qualified = (table: string): string => `public.${quoteIdent(table)}`

async function listTables(client: PoolClient): Promise<string[]> {
  // Roots only: a partitioned parent covers its partitions, and a hypertable's
  // chunks live in `_timescaledb_internal`, not `public`.
  const result = await client.query<{ relname: string }>(
    `SELECT c.relname
       FROM pg_class c
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
        AND c.relkind IN ('r', 'p')
        AND NOT c.relispartition
      ORDER BY c.relname`,
  )
  return result.rows.map((row) => row.relname)
}

async function listWritableColumns(
  client: PoolClient,
  table: string,
): Promise<string[]> {
  // Generated columns are skipped: they cannot be inserted and are recomputed.
  const result = await client.query<{ attname: string }>(
    `SELECT attname
       FROM pg_attribute
      WHERE attrelid = $1::regclass
        AND attnum > 0
        AND NOT attisdropped
        AND attgenerated = ''
      ORDER BY attnum`,
    [qualified(table)],
  )
  return result.rows.map((row) => row.attname)
}

async function readMigrationState(
  client: PoolClient,
): Promise<DatabaseBackupMigrationState> {
  const result = await client.query<{
    count: string
    last_hash: string | null
  }>(
    `SELECT count(*)::text AS count,
            (SELECT hash FROM drizzle.__drizzle_migrations ORDER BY id DESC LIMIT 1) AS last_hash
       FROM drizzle.__drizzle_migrations`,
  )
  const row = result.rows[0]
  return { count: Number(row?.count ?? 0), lastHash: row?.last_hash ?? null }
}

const control = (payload: unknown): string =>
  `${CONTROL_PREFIX}${JSON.stringify(payload)}`

/**
 * Streams every row of every table in `public` to `write`, one line each,
 * from a single read-only snapshot so the tables are mutually consistent.
 */
export async function exportDatabase(
  write: (line: string) => Promise<void>,
  onProgress?: (progress: DatabaseBackupProgress) => void,
): Promise<{ tables: number; rows: number }> {
  const client = await db.$client.connect()
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY")
    const tables = await listTables(client)
    const header: DatabaseBackupHeader = {
      format: DATABASE_BACKUP_FORMAT,
      version: DATABASE_BACKUP_VERSION,
      createdAt: new Date().toISOString(),
      migrations: await readMigrationState(client),
      tables: tables.length,
    }
    await write(control(header))

    let totalRows = 0
    let tablesDone = 0
    for (const table of tables) {
      const columns = await listWritableColumns(client, table)
      await write(control({ table, columns }))
      const columnList = columns.map(quoteIdent).join(", ")
      await client.query(
        `DECLARE backup_cursor NO SCROLL CURSOR FOR
           SELECT row_to_json(t)::text AS line
             FROM (SELECT ${columnList} FROM ${qualified(table)}) t`,
      )
      for (;;) {
        const batch = await client.query<{ line: string }>(
          `FETCH ${FETCH_SIZE} FROM backup_cursor`,
        )
        for (const row of batch.rows) {
          await write(row.line)
        }
        totalRows += batch.rows.length
        onProgress?.({
          table,
          tablesDone,
          tablesTotal: tables.length,
          rows: totalRows,
        })
        if (batch.rows.length < FETCH_SIZE) {
          break
        }
      }
      await client.query("CLOSE backup_cursor")
      tablesDone += 1
    }
    await write(control({ end: true, rows: totalRows }))
    await client.query("COMMIT")
    return { tables: tables.length, rows: totalRows }
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

const parseControl = (line: string): Record<string, unknown> => {
  try {
    const parsed: unknown = JSON.parse(line.slice(CONTROL_PREFIX.length))
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>
    }
  } catch {
    // handled below
  }
  throw new DatabaseBackupError("invalidFormat", "Malformed control line")
}

export function parseDatabaseBackupHeader(line: string): DatabaseBackupHeader {
  if (!line.startsWith(CONTROL_PREFIX)) {
    throw new DatabaseBackupError("invalidFormat", "Missing backup header")
  }
  const header = parseControl(line)
  const migrations = header.migrations as
    | Partial<DatabaseBackupMigrationState>
    | undefined
  if (
    header.format !== DATABASE_BACKUP_FORMAT ||
    header.version !== DATABASE_BACKUP_VERSION ||
    typeof migrations?.count !== "number"
  ) {
    throw new DatabaseBackupError(
      "invalidFormat",
      "Not a ChatbotX database backup",
    )
  }
  return header as unknown as DatabaseBackupHeader
}

async function resetSequences(client: PoolClient): Promise<void> {
  const owned = await client.query<{
    table_name: string
    column_name: string
    sequence_name: string
  }>(
    `SELECT c.table_name, c.column_name,
            pg_get_serial_sequence(format('public.%I', c.table_name), c.column_name) AS sequence_name
       FROM information_schema.columns c
       JOIN pg_class pc ON pc.relname = c.table_name
       JOIN pg_namespace pn ON pn.oid = pc.relnamespace AND pn.nspname = 'public'
      WHERE c.table_schema = 'public'
        AND pc.relkind IN ('r', 'p')
        AND NOT pc.relispartition
        AND pg_get_serial_sequence(format('public.%I', c.table_name), c.column_name) IS NOT NULL`,
  )
  for (const row of owned.rows) {
    await client.query(
      `SELECT setval($1::regclass,
                     COALESCE((SELECT max(${quoteIdent(row.column_name)}) FROM ${qualified(row.table_name)}), 1),
                     (SELECT count(*) > 0 FROM ${qualified(row.table_name)}))`,
      [row.sequence_name],
    )
  }
}

/**
 * Replaces the contents of every table in `public` with the rows read from
 * `lines`. Everything happens in one transaction: any failure — a schema
 * mismatch, a malformed row, a file cut short — rolls back and leaves the
 * database exactly as it was.
 */
export async function importDatabase(
  lines: AsyncIterable<string>,
  onProgress?: (progress: DatabaseBackupProgress) => void,
): Promise<{ tables: number; rows: number }> {
  const client = await db.$client.connect()
  try {
    await client.query("BEGIN")
    await client.query("SET LOCAL statement_timeout = 0")
    await client.query(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`)
    // Rows arrive table by table, not in foreign-key order, and must keep
    // their original `updatedAt`: skip FK checks and user triggers.
    await client.query("SET LOCAL session_replication_role = replica")

    const current = await readMigrationState(client)
    const tables = await listTables(client)
    const known = new Set(tables)

    let header: DatabaseBackupHeader | null = null
    let table: string | null = null
    let insertSql = ""
    let batch: string[] = []
    let batchBytes = 0
    let totalRows = 0
    let tablesDone = 0
    let ended = false

    const flush = async () => {
      if (!table || batch.length === 0) {
        return
      }
      await client.query(insertSql, [`[${batch.join(",")}]`])
      totalRows += batch.length
      batch = []
      batchBytes = 0
      onProgress?.({
        table,
        tablesDone,
        tablesTotal: header?.tables ?? tables.length,
        rows: totalRows,
      })
    }

    for await (const line of lines) {
      if (!line) {
        continue
      }
      if (!header) {
        header = parseDatabaseBackupHeader(line)
        if (
          header.migrations.count !== current.count ||
          header.migrations.lastHash !== current.lastHash
        ) {
          throw new DatabaseBackupError(
            "schemaMismatch",
            "The backup was made on a different database schema version",
          )
        }
        if (tables.length > 0) {
          await client.query(
            `TRUNCATE TABLE ${tables.map(qualified).join(", ")} RESTART IDENTITY CASCADE`,
          )
        }
        continue
      }
      if (!line.startsWith(CONTROL_PREFIX)) {
        if (!table) {
          throw new DatabaseBackupError("invalidFormat", "Row before a table")
        }
        batch.push(line)
        batchBytes += line.length
        if (
          batch.length >= INSERT_BATCH_ROWS ||
          batchBytes >= INSERT_BATCH_BYTES
        ) {
          await flush()
        }
        continue
      }

      await flush()
      const message = parseControl(line)
      if (message.end === true) {
        if (message.rows !== totalRows) {
          throw new DatabaseBackupError("truncated", "Row count mismatch")
        }
        ended = true
        continue
      }
      if (
        typeof message.table !== "string" ||
        !Array.isArray(message.columns)
      ) {
        throw new DatabaseBackupError("invalidFormat", "Unknown control line")
      }
      if (!known.has(message.table)) {
        throw new DatabaseBackupError(
          "unknownTable",
          `Unknown table in backup: ${message.table}`,
        )
      }
      if (table) {
        tablesDone += 1
      }
      table = message.table
      const writable = new Set(await listWritableColumns(client, table))
      const columns = (message.columns as unknown[]).filter(
        (column): column is string =>
          typeof column === "string" && writable.has(column),
      )
      const columnList = columns.map(quoteIdent).join(", ")
      insertSql = `INSERT INTO ${qualified(table)} (${columnList})
                   SELECT ${columnList}
                     FROM json_populate_recordset(NULL::${qualified(table)}, $1::json)`
    }

    if (!(header && ended)) {
      throw new DatabaseBackupError(
        "truncated",
        "The backup file is incomplete",
      )
    }

    await resetSequences(client)
    await client.query("COMMIT")
    return { tables: header.tables, rows: totalRows }
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined)
    throw error
  } finally {
    client.release()
  }
}

/**
 * Rebuilds TimescaleDB continuous aggregates after an import. Their source
 * rows were replaced with triggers off, so the materialised data is stale.
 * `refresh_continuous_aggregate` cannot run inside a transaction block.
 */
export async function refreshContinuousAggregates(): Promise<string[]> {
  const failed: string[] = []
  const client = await db.$client.connect()
  try {
    const exists = await client.query(
      "SELECT to_regclass('timescaledb_information.continuous_aggregates') AS view",
    )
    if (!exists.rows[0]?.view) {
      return failed
    }
    const views = await client.query<{ name: string }>(
      `SELECT format('%I.%I', view_schema, view_name) AS name
         FROM timescaledb_information.continuous_aggregates`,
    )
    for (const view of views.rows) {
      try {
        await client.query(
          "CALL refresh_continuous_aggregate($1::regclass, NULL, NULL)",
          [view.name],
        )
      } catch {
        failed.push(view.name)
      }
    }
  } finally {
    client.release()
  }
  return failed
}
