import fs from "node:fs"
import path from "node:path"
import { PrismaD1 } from "@prisma/adapter-d1"
import { describe, expect, it } from "vitest"
import { loadScheduler } from "@shared/learning/fsrs"
import type { SessionUpload } from "@shared/learning/upload"
import { EXERCISE_MODULE_TYPES } from "@shared/exercises/registry"
import type { PrismaClient as WorkerPrisma } from "../worker/db/client"
import { MAX_REPLAY_ANSWERS, saveSession } from "../worker/db/learning"
import { loadLearnerStats } from "../worker/db/stats"
import { PrismaClient } from "../worker/db/generated-node/client"
import { asD1, NodeD1Database } from "./d1"

// The work of one upload or statistics request must not grow with the account's stored history.

const HOUR = 3_600_000
const T0 = Date.UTC(2026, 11, 1, 8)

function setup() {
  const db = new NodeD1Database(":memory:")
  const dir = path.resolve(import.meta.dirname, "../../migrations")
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) {
    db.withConnection((connection) => connection.exec(fs.readFileSync(path.join(dir, file), "utf8")))
  }
  const now = new Date().toISOString()
  db.withConnection((connection) =>
    connection
      .prepare('INSERT INTO "user" ("id","name","email","email_verified","username","onboarding_completed","role","created_at","updated_at") VALUES (?,?,?,1,?,1,?,?,?)')
      .run("learner", "", "learner@example.test", "learner", "user", now, now),
  )
  const DB = asD1(db)
  const prisma = new PrismaClient({ adapter: new PrismaD1(DB) }) as unknown as WorkerPrisma
  return { db, DB, prisma }
}

let sessions = 0
function upload(times: number[], correct = true): SessionUpload {
  sessions++
  return {
    id: `00000000-0000-4000-8000-${String(sessions).padStart(12, "0")}`,
    packId: "pack",
    mode: "learn",
    startedAt: Math.min(...times),
    finishedAt: Math.max(...times),
    locale: "en",
    contentVersion: 1,
    utcOffset: 60,
    answers: times.map((answeredAt) => ({
      itemKey: "item",
      exerciseId: "exercise",
      module: EXERCISE_MODULE_TYPES[0],
      correct,
      rating: correct ? 3 : 1,
      givenKey: correct ? "item" : "other",
      durationMs: 1000,
      answeredAt,
    })),
  }
}

/** A client whose statements are recorded in `reads`. */
function watch(db: NodeD1Database) {
  const reads: string[] = []
  const watched = new Proxy(db, {
    get(target, property, receiver) {
      if (property === "prepare") return (sql: string) => (reads.push(sql), target.prepare(sql))
      const value = Reflect.get(target, property, receiver)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
  const DB = asD1(watched as unknown as NodeD1Database)
  return { DB, prisma: new PrismaClient({ adapter: new PrismaD1(DB) }) as unknown as WorkerPrisma, reads }
}
const readsHistory = (reads: string[]) => reads.some((sql) => /FROM `main`\.`review` WHERE .*`item_key` IN/.test(sql))

const card = (db: NodeD1Database) =>
  db.withConnection((connection) =>
    connection.prepare('SELECT "correct_count" AS c, "wrong_count" AS w, "last_answered_at" AS last FROM "card_state"').get() as { c: number; w: number; last: string },
  )

describe("review history", async () => {
  const sched = await loadScheduler()

  it("replays a card's stored answers for a late answer", async () => {
    const { db, DB, prisma } = setup()
    await saveSession(DB, prisma, sched, "learner", "dataset", upload([T0 + 10 * HOUR, T0 + 30 * HOUR, T0 + 60 * HOUR]), ["item"])
    expect(card(db)).toMatchObject({ c: 3, w: 0 })
    const w = watch(db)
    await saveSession(w.DB, w.prisma, sched, "learner", "dataset", upload([T0], false), ["item"])
    expect(readsHistory(w.reads)).toBe(true)
    // Rebuilt from all four answers, whatever order they arrived in.
    expect(card(db)).toMatchObject({ c: 3, w: 1, last: new Date(T0 + 60 * HOUR).toISOString() })
  })

  it("keeps the state of a card with a long history instead of replaying it", async () => {
    const { db, DB, prisma } = setup()
    await saveSession(DB, prisma, sched, "learner", "dataset", upload([T0 + 10 * HOUR, T0 + 30 * HOUR]), ["item"])
    db.withConnection((connection) => connection.exec(`UPDATE "card_state" SET "correct_count" = ${MAX_REPLAY_ANSWERS + 1}`))
    const w = watch(db)
    // One late answer and one newer one: the late one is stored without moving the card, the newer one moves it.
    await saveSession(w.DB, w.prisma, sched, "learner", "dataset", upload([T0, T0 + 40 * HOUR], false), ["item"])
    expect(readsHistory(w.reads)).toBe(false)
    expect(card(db)).toMatchObject({ c: MAX_REPLAY_ANSWERS + 1, w: 1, last: new Date(T0 + 40 * HOUR).toISOString() })
    const stored = db.withConnection((connection) =>
      connection.prepare('SELECT "answered_at" AS at, "affects_schedule" AS moved FROM "review" WHERE "correct" = 0 ORDER BY "answered_at"').all(),
    ) as { at: string; moved: number }[]
    expect(stored).toHaveLength(2)
    expect(stored[0]).toMatchObject({ at: new Date(T0).toISOString(), moved: 0 })
  })

  it("counts mix-ups from the newest wrong answers through an index", async () => {
    const { db, DB, prisma } = setup()
    await saveSession(DB, prisma, sched, "learner", "dataset", upload([T0, T0 + HOUR, T0 + 2 * HOUR], false), ["item"])
    const stats = await loadLearnerStats(prisma, "learner")
    expect(stats.confusions).toEqual([{ datasetId: "dataset", itemKey: "item", givenKey: "other", count: 3 }])
    const plan = db.withConnection((connection) =>
      connection
        .prepare(`EXPLAIN QUERY PLAN SELECT "dataset_id", "item_key", "given_key" FROM "review" WHERE "user_id" = ? AND "correct" = 0 ORDER BY "answered_at" DESC LIMIT 5000`)
        .all("learner"),
    ) as { detail: string }[]
    const details = plan.map((row) => row.detail).join("\n")
    expect(details).toMatch(/SEARCH review USING INDEX review_user_id_correct_answered_at_idx \(user_id=\? AND correct=\?\)/)
    expect(details).not.toMatch(/TEMP B-TREE/)
  })
})
