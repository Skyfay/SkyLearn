import fs from "node:fs"
import path from "node:path"
import { PrismaD1 } from "@prisma/adapter-d1"
import { describe, expect, it } from "vitest"
import type { PrismaClient as WorkerPrisma } from "../worker/db/client"
import { startedPacks } from "../worker/db/profile"
import { PrismaClient } from "../worker/db/generated-node/client"
import { asD1, NodeD1Database } from "./d1"

// Anyone can view a public profile, so the "started packs" lookup must not read every session the
// owner ever stored: one index lookup per known pack.

function database(): NodeD1Database {
  const db = new NodeD1Database(":memory:")
  const dir = path.resolve(import.meta.dirname, "../../migrations")
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) {
    db.withConnection((connection) => connection.exec(fs.readFileSync(path.join(dir, file), "utf8")))
  }
  const now = new Date().toISOString()
  db.withConnection((connection) => {
    connection
      .prepare('INSERT INTO "user" ("id","name","email","email_verified","username","onboarding_completed","role","created_at","updated_at") VALUES (?,?,?,1,?,1,?,?,?)')
      .run("learner", "", "learner@example.test", "learner", "user", now, now)
    const session = connection.prepare(
      'INSERT INTO "study_session" ("id","user_id","pack_id","dataset_id","mode","started_at","finished_at","locale","content_version","utc_offset","item_count","correct_count","duration_ms") VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)',
    )
    for (let i = 0; i < 500; i++) session.run(`a-${i}`, "learner", "flags-europe", "flags", "learn", now, now, "en", 1, 0, 1, 1, 1000)
    session.run("b-0", "learner", "capitals-europe", "capitals", "learn", now, now, "en", 1, 0, 1, 1, 1000)
  })
  return db
}

/** Records every statement with its parameters, as the D1 adapter sends them. */
function recording(db: NodeD1Database, log: { sql: string; params: unknown[] }[]): D1Database {
  const wrapped = new Proxy(db, {
    get(target, property, receiver) {
      if (property === "prepare") {
        return (sql: string) => {
          const statement = target.prepare(sql)
          const entry = { sql, params: [] as unknown[] }
          log.push(entry)
          const bind = statement.bind.bind(statement)
          statement.bind = (...params: unknown[]) => {
            entry.params = params
            return bind(...params)
          }
          return statement
        }
      }
      const value = Reflect.get(target, property, receiver)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
  return asD1(wrapped as unknown as NodeD1Database)
}

describe("started packs of a public profile", () => {
  it("lists each started pack once, only among the known packs", async () => {
    const db = database()
    const prisma = new PrismaClient({ adapter: new PrismaD1(asD1(db)) }) as unknown as WorkerPrisma
    const started = await startedPacks(prisma, "learner", ["flags-europe", "capitals-europe", "flags-asia"])
    expect(started.sort()).toEqual(["capitals-europe", "flags-europe"])
    expect(await startedPacks(prisma, "learner", [])).toEqual([])
  })

  it("looks sessions up through the (user, pack) index instead of reading all of them", async () => {
    const db = database()
    const log: { sql: string; params: unknown[] }[] = []
    const prisma = new PrismaClient({ adapter: new PrismaD1(recording(db, log)) }) as unknown as WorkerPrisma
    await startedPacks(prisma, "learner", ["flags-europe", "capitals-europe"])
    const query = log.find((entry) => entry.sql.includes("study_session"))
    expect(query).toBeDefined()
    const plan = db.withConnection((connection) =>
      connection.prepare(`EXPLAIN QUERY PLAN ${query!.sql}`).all(...(query!.params as (string | number)[])),
    ) as { detail: string }[]
    const details = plan.map((row) => row.detail).join("\n")
    expect(details).toMatch(/SEARCH s (EXISTS )?USING COVERING INDEX study_session_user_id_pack_id_idx \(user_id=\? AND pack_id=\?\)/)
    expect(details).not.toMatch(/SCAN s\b/)
  })
})
