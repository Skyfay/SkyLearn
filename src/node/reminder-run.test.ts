import fs from "node:fs"
import path from "node:path"
import { PrismaD1 } from "@prisma/adapter-d1"
import { describe, expect, it, vi } from "vitest"
import type { PrismaClient as WorkerPrisma } from "../worker/db/client"
import { PrismaClient } from "../worker/db/generated-node/client"
import { runReminders } from "../worker/notifications/reminders"
import { asD1, NodeD1Database } from "./d1"

// One cron run handles a bounded number of reminders, the longest-waiting first, and claims a
// reminder only once its notice is ready, so nobody loses the day's reminder to a failed run.

vi.mock("virtual:skylearn/content-index", () => ({ default: { packs: {} } }))
vi.mock("../worker/notifications/service", () => ({ notify: vi.fn(async () => ({ sent: ["in_app"] })) }))
const failing = new Set<string>()
vi.mock("../worker/db/selection", () => ({
  loadLearnSelection: vi.fn(async (_prisma: unknown, userId: string) => {
    if (failing.has(userId)) throw new Error("Too many API requests by single Worker invocation")
    return { started: [], choices: [] }
  }),
}))

const NOW = new Date(Date.UTC(2026, 11, 1, 18, 30))

function setup(users: { id: string; minute: number }[]) {
  const db = new NodeD1Database(":memory:")
  const dir = path.resolve(import.meta.dirname, "../../migrations")
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) {
    db.withConnection((connection) => connection.exec(fs.readFileSync(path.join(dir, file), "utf8")))
  }
  const now = new Date().toISOString()
  db.withConnection((connection) => {
    const user = connection.prepare(
      'INSERT INTO "user" ("id","name","email","email_verified","username","onboarding_completed","role","created_at","updated_at") VALUES (?,?,?,1,?,1,?,?,?)',
    )
    const setting = connection.prepare('INSERT INTO "notification_setting" ("user_id","timezone","reminder_minute","updated_at") VALUES (?,?,?,?)')
    for (const { id, minute } of users) {
      user.run(id, "", `${id}@example.test`, id, "user", now, now)
      setting.run(id, "UTC", minute, now)
    }
  })
  const prisma = new PrismaClient({ adapter: new PrismaD1(asD1(db)) }) as unknown as WorkerPrisma
  const claimed = () =>
    (db.withConnection((connection) => connection.prepare('SELECT "user_id" AS id FROM "notification_setting" WHERE "last_reminder_on" IS NOT NULL ORDER BY "user_id"').all()) as { id: string }[]).map(
      (row) => row.id,
    )
  return { prisma, claimed }
}

describe("runReminders", () => {
  it("handles at most the limit per run, the longest-waiting first", async () => {
    const { prisma, claimed } = setup([
      { id: "a", minute: 18 * 60 + 30 },
      { id: "b", minute: 17 * 60 },
      { id: "c", minute: 18 * 60 },
    ])
    expect(await runReminders({} as Env, prisma, NOW, 2)).toMatchObject({ checked: 3, left: 1 })
    expect(claimed()).toEqual(["b", "c"])
    expect(await runReminders({} as Env, prisma, NOW, 2)).toMatchObject({ left: 0 })
    expect(claimed()).toEqual(["a", "b", "c"])
  })

  it("leaves the reminder unclaimed when building it fails", async () => {
    const { prisma, claimed } = setup([{ id: "d", minute: 18 * 60 }])
    failing.add("d")
    await runReminders({} as Env, prisma, NOW)
    expect(claimed()).toEqual([])
    failing.delete("d")
    await runReminders({} as Env, prisma, NOW)
    expect(claimed()).toEqual(["d"])
  })
})
