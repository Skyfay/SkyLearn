import fs from "node:fs"
import path from "node:path"
import { PrismaD1 } from "@prisma/adapter-d1"
import { describe, expect, it } from "vitest"
import { createAuth } from "../worker/auth"
import { banUser } from "../worker/db/admin"
import type { PrismaClient as WorkerPrisma } from "../worker/db/client"
import { PrismaClient } from "../worker/db/generated-node/client"
import { asD1, NodeD1Database } from "./d1"

// A ban that commits while a sign-in creates its session must not leave that session usable,
// whichever database read of the session hooks it lands before.

const SECRET = "test-secret-0123456789abcdef0123456789abcdef"
const ORIGIN = "http://localhost:5173"

function database(): NodeD1Database {
  const db = new NodeD1Database(":memory:")
  const dir = path.resolve(import.meta.dirname, "../../migrations")
  for (const file of fs.readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) {
    db.withConnection((connection) => connection.exec(fs.readFileSync(path.join(dir, file), "utf8")))
  }
  const now = new Date().toISOString()
  db.withConnection((connection) => {
    const insert = connection.prepare(
      'INSERT INTO "user" ("id","name","email","email_verified","username","onboarding_completed","role","created_at","updated_at") VALUES (?,?,?,1,?,1,?,?,?)',
    )
    insert.run("admin", "", "admin@example.test", "admin", "admin", now, now)
    insert.run("learner", "", "learner@example.test", "learner", "user", now, now)
  })
  return db
}

/** Runs the ban right before the first statement that matches, as if it committed at that moment. */
function banBefore(db: NodeD1Database, match: (sql: string) => boolean): D1Database {
  let fired = false
  const racing = new Proxy(db, {
    get(target, property, receiver) {
      if (property === "prepare") {
        return (sql: string) => {
          if (!fired && match(sql)) {
            fired = true
            void banUser(asD1(db), "admin", "learner", "test", null)
          }
          return target.prepare(sql)
        }
      }
      const value = Reflect.get(target, property, receiver)
      return typeof value === "function" ? value.bind(target) : value
    },
  })
  return asD1(racing as unknown as NodeD1Database)
}

async function createSession(DB: D1Database): Promise<unknown> {
  const env = { DB, APP_URL: ORIGIN, BETTER_AUTH_SECRET: SECRET, ADMIN_USER_IDS: "", MAIL_PROVIDER: "none", OIDC_PROVIDERS: "", TURNSTILE_ENABLED: "false" } as unknown as Env
  // The Node build swaps in this client for the Worker's (vite.server.config.ts).
  const prisma = new PrismaClient({ adapter: new PrismaD1(DB) }) as unknown as WorkerPrisma
  const auth = createAuth({ env, prisma, background: () => undefined })
  const context = await auth.$context
  return context.internalAdapter.createSession("learner", false).then(
    () => null,
    (error: { body?: { code?: string } }) => error.body?.code ?? String(error),
  )
}

const sessions = (db: NodeD1Database) => db.withConnection((connection) => connection.prepare('SELECT COUNT(*) AS n FROM "session"').get()) as { n: number }

describe("ban during sign-in", () => {
  it("refuses the session when the ban lands after the admin plugin's check", async () => {
    const db = database()
    expect(await createSession(banBefore(db, (sql) => /^\s*SELECT/i.test(sql) && sql.includes("recovery_started_at") && !sql.includes("email")))).toBe("BANNED_USER")
    expect(sessions(db).n).toBe(0)
  })

  it("removes the session when the ban lands before it is written", async () => {
    const db = database()
    expect(await createSession(banBefore(db, (sql) => /^\s*INSERT INTO\W+(main\W+)?session\W/i.test(sql)))).not.toBeNull()
    expect(sessions(db).n).toBe(0)
  })
})
