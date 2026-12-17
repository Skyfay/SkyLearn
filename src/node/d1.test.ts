import { describe, expect, it } from "vitest"
import { NodeD1Database } from "./d1"
import { applyMigrations } from "./migrate"

function database() {
  const db = new NodeD1Database(":memory:")
  db.withConnection((c) =>
    c.exec(`CREATE TABLE "t" ("id" TEXT PRIMARY KEY, "n" INTEGER NOT NULL, "flag" BOOLEAN, "data" BLOB);
            CREATE TABLE "log" ("id" INTEGER PRIMARY KEY AUTOINCREMENT, "what" TEXT)`),
  )
  return db
}

describe("NodeD1Database", () => {
  it("binds, reads and counts changes like D1", async () => {
    const db = database()
    const insert = await db.prepare('INSERT INTO "t" ("id", "n", "flag") VALUES (?, ?, ?)').bind("a", 1, true).run()
    expect(insert.meta.changes).toBe(1)
    expect(await db.prepare('SELECT "flag" FROM "t" WHERE "id" = ?').bind("a").first("flag")).toBe(1)
    expect(await db.prepare('SELECT * FROM "t" WHERE "id" = ?').bind("zz").first()).toBeNull()
    const { results } = await db.prepare('SELECT "id", "n" FROM "t"').all()
    expect(results).toEqual([{ id: "a", n: 1 }])
    const update = await db.prepare('UPDATE "t" SET "n" = "n" + 1').run()
    expect(update.meta.changes).toBe(1)
  })

  it("returns raw rows with column names for the Prisma adapter, blobs as arrays", async () => {
    const db = database()
    await db.prepare('INSERT INTO "t" ("id", "n", "data") VALUES (?, ?, ?)').bind("b", 2, [1, 2, 3]).run()
    expect(await db.prepare('SELECT "id", "data" FROM "t"').raw({ columnNames: true })).toEqual([["id", "data"], ["b", [1, 2, 3]]])
    expect(await db.prepare('SELECT "id" FROM "t"').raw()).toEqual([["b"]])
  })

  it("reads rows from INSERT … RETURNING", async () => {
    const db = database()
    const { results, meta } = await db.prepare('INSERT INTO "log" ("what") VALUES (?) RETURNING "id"').bind("x").all()
    expect(results).toEqual([{ id: 1 }])
    expect(meta.changes).toBe(1)
  })

  it("runs a batch as one transaction", async () => {
    const db = database()
    const [first] = await db.batch([
      db.prepare('INSERT INTO "t" ("id", "n") VALUES (?, ?)').bind("c", 1),
      db.prepare('INSERT INTO "log" ("what") SELECT ? WHERE changes() > 0').bind("inserted"),
    ])
    expect(first.meta.changes).toBe(1)
    expect((await db.prepare('SELECT COUNT(*) AS n FROM "log"').first<{ n: number }>())?.n).toBe(1)

    await expect(
      db.batch([
        db.prepare('INSERT INTO "log" ("what") VALUES (?)').bind("lost"),
        db.prepare('INSERT INTO "t" ("id", "n") VALUES (?, ?)').bind("c", 2),
      ]),
    ).rejects.toThrow(/D1_ERROR: UNIQUE constraint failed: t.id/)
    expect((await db.prepare('SELECT COUNT(*) AS n FROM "log"').first<{ n: number }>())?.n).toBe(1)
  })

  it("refuses values D1 cannot bind", () => {
    const db = database()
    expect(() => db.prepare("SELECT ?").bind(undefined)).toThrow(/D1_TYPE_ERROR/)
  })
})

describe("applyMigrations", () => {
  it("applies each migration once, in order, and keeps the wrangler table", () => {
    const db = new NodeD1Database(":memory:")
    const migrations = [
      { name: "0002_more.sql", sql: 'ALTER TABLE "a" ADD COLUMN "b" TEXT;' },
      { name: "0001_init.sql", sql: 'CREATE TABLE "a" ("id" TEXT);' },
    ]
    expect(db.withConnection((c) => applyMigrations(c, migrations))).toEqual(["0001_init.sql", "0002_more.sql"])
    expect(db.withConnection((c) => applyMigrations(c, migrations))).toEqual([])
    const names = db.withConnection((c) => c.prepare('SELECT "name" FROM "d1_migrations" ORDER BY "id"').all())
    expect(names.map((row) => row.name)).toEqual(["0001_init.sql", "0002_more.sql"])
  })

  it("rolls a failed migration back", () => {
    const db = new NodeD1Database(":memory:")
    const broken = [{ name: "0001_broken.sql", sql: 'CREATE TABLE "x" ("id" TEXT); INSERT INTO "missing" VALUES (1);' }]
    expect(() => db.withConnection((c) => applyMigrations(c, broken))).toThrow(/0001_broken.sql/)
    const tables = db.withConnection((c) => c.prepare("SELECT name FROM sqlite_master WHERE name = 'x'").all())
    expect(tables).toEqual([])
  })
})
