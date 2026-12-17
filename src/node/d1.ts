// The D1 API on a SQLite file, for the Node server (Docker image). The Worker's code talks to
// `env.DB` (its own SQL under src/worker/db and Prisma through @prisma/adapter-d1); this gives it
// the same interface over node:sqlite, so both runtimes run the same queries on the same schema.
// Only what the app and the Prisma adapter use is here: prepare, bind, first, all, run, raw, batch
// and exec. Unlike D1, a batch here is a real transaction (BEGIN IMMEDIATE … COMMIT).

import { DatabaseSync, type SQLInputValue, type StatementSync } from "node:sqlite"

type Row = Record<string, unknown>

/** Converts what the app binds to what SQLite stores, as D1 does (booleans become 1 and 0). */
function toSqlite(value: unknown): SQLInputValue {
  if (value === null || typeof value === "string" || typeof value === "number" || typeof value === "bigint") return value
  if (typeof value === "boolean") return value ? 1 : 0
  if (value instanceof Uint8Array) return value
  if (value instanceof ArrayBuffer) return new Uint8Array(value)
  // The Prisma adapter passes bytes as an array of numbers.
  if (Array.isArray(value)) return Uint8Array.from(value as number[])
  throw new TypeError(`D1_TYPE_ERROR: Type '${typeof value}' not supported for value '${String(value)}'`)
}

/** Blobs come back as arrays of numbers, as from D1. */
function fromSqlite(value: unknown): unknown {
  return value instanceof Uint8Array ? Array.from(value) : value
}

function plainRow(row: Row): Row {
  const out: Row = {}
  for (const key of Object.keys(row)) out[key] = fromSqlite(row[key])
  return out
}

/** D1's error messages start with "D1_ERROR: " (the Prisma adapter and some app code read them). */
function d1Error(error: unknown): Error {
  if (!(error instanceof Error)) return new Error(`D1_ERROR: ${String(error)}`)
  return new Error(`D1_ERROR: ${error.message}`, { cause: error })
}

interface Meta {
  duration: number
  size_after: number
  rows_read: number
  rows_written: number
  last_row_id: number
  changed_db: boolean
  changes: number
}

function meta(changes: number, lastRowId: number | bigint, started: number): Meta {
  return {
    duration: performance.now() - started,
    size_after: 0,
    rows_read: 0,
    rows_written: changes,
    last_row_id: Number(lastRowId),
    changed_db: changes > 0,
    changes,
  }
}

export class NodeD1PreparedStatement {
  constructor(
    private readonly db: NodeD1Database,
    readonly sql: string,
    readonly params: SQLInputValue[] = [],
  ) {}

  bind(...values: unknown[]): NodeD1PreparedStatement {
    return new NodeD1PreparedStatement(this.db, this.sql, values.map(toSqlite))
  }

  private statement(): StatementSync {
    return this.db.statement(this.sql)
  }

  /** Runs the statement: rows for a query (also INSERT … RETURNING), the changes for the rest. */
  execute(): { results: Row[]; meta: Meta } {
    const started = performance.now()
    try {
      const statement = this.statement()
      if (statement.columns().length > 0) {
        const results = (statement.all(...this.params) as Row[]).map(plainRow)
        // A write with RETURNING also has columns; a plain query changes nothing.
        const changes = /^\s*(select|with|pragma)\b/i.test(this.sql) ? 0 : this.db.changes()
        return { results, meta: meta(changes, 0, started) }
      }
      const result = statement.run(...this.params)
      return { results: [], meta: meta(Number(result.changes), result.lastInsertRowid, started) }
    } catch (error) {
      throw d1Error(error)
    }
  }

  async first<T = Row>(column?: string): Promise<T | null> {
    const [row] = this.execute().results
    if (!row) return null
    if (column === undefined) return row as T
    if (!(column in row)) throw new Error(`D1_COLUMN_NOTFOUND: Column not found (${column})`)
    return row[column] as T
  }

  async all<T = Row>(): Promise<{ results: T[]; success: true; meta: Meta }> {
    const { results, meta } = this.execute()
    return { results: results as T[], success: true, meta }
  }

  async run<T = Row>(): Promise<{ results: T[]; success: true; meta: Meta }> {
    return this.all<T>()
  }

  async raw<T = unknown[]>(options?: { columnNames?: boolean }): Promise<T[]> {
    try {
      const statement = this.statement()
      const names = statement.columns().map((column) => column.name)
      if (names.length === 0) {
        statement.run(...this.params)
        return (options?.columnNames ? [[]] : []) as T[]
      }
      statement.setReturnArrays(true)
      try {
        const rows = (statement.all(...this.params) as unknown as unknown[][]).map((row) => row.map(fromSqlite))
        return (options?.columnNames ? [names, ...rows] : rows) as T[]
      } finally {
        statement.setReturnArrays(false)
      }
    } catch (error) {
      throw d1Error(error)
    }
  }
}

export class NodeD1Database {
  private readonly connection: DatabaseSync
  /** Prepared statements by SQL; most of the app's SQL is a fixed set of strings. */
  private readonly cache = new Map<string, StatementSync>()

  constructor(path: string) {
    this.connection = new DatabaseSync(path)
    // WAL lets readers (backups, the e2e tests' own connection) work while the app writes; the busy
    // timeout waits for such a connection instead of failing at once.
    this.connection.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000; PRAGMA foreign_keys = ON; PRAGMA synchronous = NORMAL")
  }

  statement(sql: string): StatementSync {
    let statement = this.cache.get(sql)
    if (!statement) {
      statement = this.connection.prepare(sql)
      if (this.cache.size >= 500) this.cache.delete(this.cache.keys().next().value!)
      this.cache.set(sql, statement)
    }
    return statement
  }

  changes(): number {
    const row = this.connection.prepare("SELECT changes() AS n").get() as { n: number } | undefined
    return row?.n ?? 0
  }

  prepare(sql: string): NodeD1PreparedStatement {
    return new NodeD1PreparedStatement(this, sql)
  }

  /** All statements in one transaction: either all of them take effect or none. */
  async batch<T = Row>(statements: NodeD1PreparedStatement[]): Promise<{ results: T[]; success: true; meta: Meta }[]> {
    this.connection.exec("BEGIN IMMEDIATE")
    try {
      const results = statements.map((statement) => {
        const { results, meta } = statement.execute()
        return { results: results as T[], success: true as const, meta }
      })
      this.connection.exec("COMMIT")
      return results
    } catch (error) {
      this.connection.exec("ROLLBACK")
      throw error
    }
  }

  async exec(sql: string): Promise<{ count: number; duration: number }> {
    const started = performance.now()
    try {
      this.connection.exec(sql)
    } catch (error) {
      throw d1Error(error)
    }
    return { count: sql.split(";").filter((part) => part.trim()).length, duration: performance.now() - started }
  }

  /** Runs `fn` with the raw connection (migrations, checks). */
  withConnection<T>(fn: (connection: DatabaseSync) => T): T {
    return fn(this.connection)
  }

  close(): void {
    this.cache.clear()
    this.connection.close()
  }
}

/** The database as the Worker's code expects it (`env.DB`). */
export function asD1(db: NodeD1Database): D1Database {
  return db as unknown as D1Database
}
