// Applies the SQL files of migrations/ to the SQLite database on start, like
// `wrangler d1 migrations apply`: in name order, each once, recorded in the same `d1_migrations`
// table. A database copied from D1 (`wrangler d1 export`) therefore continues where it was.

import type { DatabaseSync } from "node:sqlite"

export interface Migration {
  name: string
  sql: string
}

const TABLE = `CREATE TABLE IF NOT EXISTS "d1_migrations" (
  "id" INTEGER PRIMARY KEY AUTOINCREMENT,
  "name" TEXT UNIQUE,
  "applied_at" TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
)`

/** Applies every migration not yet recorded, each in its own transaction. Returns the names applied. */
export function applyMigrations(connection: DatabaseSync, migrations: Migration[]): string[] {
  connection.exec(TABLE)
  const applied = new Set((connection.prepare('SELECT "name" FROM "d1_migrations"').all() as { name: string }[]).map((row) => row.name))
  const done: string[] = []
  for (const migration of [...migrations].sort((a, b) => a.name.localeCompare(b.name))) {
    if (applied.has(migration.name)) continue
    connection.exec("BEGIN IMMEDIATE")
    try {
      connection.exec(migration.sql)
      connection.prepare('INSERT INTO "d1_migrations" ("name") VALUES (?)').run(migration.name)
      connection.exec("COMMIT")
    } catch (error) {
      connection.exec("ROLLBACK")
      throw new Error(`Migration ${migration.name} failed: ${error instanceof Error ? error.message : String(error)}`, { cause: error })
    }
    done.push(migration.name)
  }
  return done
}

/** The migrations from files keyed by path (import.meta.glob of migrations/*.sql). */
export function migrationsFromFiles(files: Record<string, string>): Migration[] {
  return Object.entries(files).map(([file, sql]) => ({ name: file.split("/").pop()!, sql }))
}
