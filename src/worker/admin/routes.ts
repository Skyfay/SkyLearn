import type { Context } from "hono"
import { Hono } from "hono"
import { z } from "zod"
import { isLegalKind, LEGAL_MAX_CHARS } from "@shared/legal"
import { isLocale } from "../../client/paraglide/runtime.js"
import type { AppEnv } from "../app"
import { FRESH_SESSION_SECONDS } from "../auth/policy"
import { currentUser, readJson, type CurrentUser } from "../current-user"
import {
  banUser,
  deleteUser,
  findActionTarget,
  listUsers,
  loadInstanceOverview,
  loadUserDetail,
  passwordWithoutSecondFactor,
  revokeSessions,
  setRole,
  unbanUser,
  USER_FILTERS,
  type UserFilter,
} from "../db/admin"
import { allLegalPages, saveLegalPage } from "../db/legal"

// The admin API. Every request checks on the server that the caller is an admin (role "admin",
// or listed in the optional ADMIN_USER_IDS fallback) with an unrestricted session of the current auth epoch; an admin who signs in
// with a password must have the authenticator app on. Changing a role and deleting an account
// also need a sign-in from the last 15 minutes. Admins never act on themselves here, and an
// account that is an admin must lose the role before it can be banned or deleted. The role is
// never taken from the last account that has it.
//
//   GET  /api/admin/overview                     figures of the instance
//   GET  /api/admin/users?q=&filter=&page=       user list
//   GET  /api/admin/users/:id                    one account (sign-in data, sessions, totals, audit log)
//   POST /api/admin/users/:id/ban                { reason?, days? }
//   POST /api/admin/users/:id/unban
//   POST /api/admin/users/:id/revoke-sessions    { sessionId? }  one session or all
//   POST /api/admin/users/:id/role               { role }        fresh sign-in, never from the last admin
//   POST /api/admin/users/:id/delete             { email }       fresh sign-in, the account's email as confirmation
//   GET  /api/admin/legal                        the instance's legal pages in every language
//   POST /api/admin/legal/:kind/:locale          { body }        Markdown; empty removes the page

export const admin = new Hono<AppEnv>()

const MAX_BODY_BYTES = 4 * 1024

type Guarded = { actor: CurrentUser; adminUserIds: string[] }

function adminIds(env: Env): string[] {
  return env.ADMIN_USER_IDS.split(",")
    .map((id) => id.trim())
    .filter(Boolean)
}

async function guard(c: Context<AppEnv>, options: { fresh?: boolean } = {}): Promise<Guarded | Response> {
  const actor = await currentUser(c)
  if (!actor) return c.json({ code: "UNAUTHORIZED" }, 401)
  const adminUserIds = adminIds(c.env)
  if (!adminUserIds.includes(actor.id) && actor.role !== "admin") return c.json({ code: "FORBIDDEN" }, 403)
  if (await passwordWithoutSecondFactor(c.var.prisma, actor.id)) return c.json({ code: "ADMIN_2FA_REQUIRED" }, 403)
  if (options.fresh && Date.now() - actor.sessionCreatedAt.getTime() > FRESH_SESSION_SECONDS * 1000) return c.json({ code: "SESSION_NOT_FRESH" }, 403)
  return { actor, adminUserIds }
}

/** Guard plus the target account of an action. */
async function guardAction(c: Context<AppEnv>, options: { fresh?: boolean; notAdmin?: boolean } = {}) {
  const guarded = await guard(c, options)
  if (guarded instanceof Response) return guarded
  const targetId = c.req.param("id") ?? ""
  if (targetId === guarded.actor.id) return c.json({ code: "NOT_ON_YOURSELF" }, 400)
  const target = await findActionTarget(c.var.prisma, guarded.adminUserIds, targetId)
  if (!target) return c.json({ code: "NOT_FOUND" }, 404)
  if (options.notAdmin && target.admin) return c.json({ code: "TARGET_IS_ADMIN" }, 400)
  return { ...guarded, target }
}

async function parseBody<T extends z.ZodType>(c: Context<AppEnv>, schema: T, maxBytes = MAX_BODY_BYTES): Promise<z.output<T> | Response> {
  const read = await readJson(c, maxBytes)
  if ("response" in read) return read.response
  const parsed = schema.safeParse(read.body)
  return parsed.success ? parsed.data : c.json({ code: "INVALID_BODY" }, 400)
}

admin.get("/overview", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  return c.json(await loadInstanceOverview(c.var.prisma, Date.now()))
})

admin.get("/users", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  const filter = (USER_FILTERS as readonly string[]).includes(c.req.query("filter") ?? "") ? (c.req.query("filter") as UserFilter) : "all"
  const page = Math.min(10_000, Math.max(1, Math.floor(Number(c.req.query("page")) || 1)))
  const query = (c.req.query("q") ?? "").slice(0, 100)
  return c.json(await listUsers(c.var.prisma, guarded.adminUserIds, { query, filter, page }))
})

admin.get("/users/:id", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  const detail = await loadUserDetail(c.var.prisma, guarded.adminUserIds, c.req.param("id"), Date.now())
  if (!detail) return c.json({ code: "NOT_FOUND" }, 404)
  return c.json({ ...detail, isSelf: detail.id === guarded.actor.id })
})

const banSchema = z.strictObject({
  reason: z.string().trim().max(200).optional(),
  days: z.number().int().min(1).max(3650).nullable().optional(),
})

admin.post("/users/:id/ban", async (c) => {
  const guarded = await guardAction(c, { notAdmin: true })
  if (guarded instanceof Response) return guarded
  const body = await parseBody(c, banSchema)
  if (body instanceof Response) return body
  const expires = body.days ? new Date(Date.now() + body.days * 86_400_000) : null
  await banUser(c.env.DB, guarded.actor.id, guarded.target.id, body.reason || null, expires)
  return c.json({ ok: true })
})

admin.post("/users/:id/unban", async (c) => {
  const guarded = await guardAction(c)
  if (guarded instanceof Response) return guarded
  await unbanUser(c.env.DB, guarded.actor.id, guarded.target.id)
  return c.json({ ok: true })
})

admin.post("/users/:id/revoke-sessions", async (c) => {
  const guarded = await guardAction(c)
  if (guarded instanceof Response) return guarded
  const body = await parseBody(c, z.strictObject({ sessionId: z.string().min(1).max(100).optional() }))
  if (body instanceof Response) return body
  const done = await revokeSessions(c.env.DB, guarded.actor.id, guarded.target.id, body.sessionId ?? null)
  return done ? c.json({ ok: true }) : c.json({ code: "NOT_FOUND" }, 404)
})

admin.post("/users/:id/role", async (c) => {
  const guarded = await guardAction(c, { fresh: true })
  if (guarded instanceof Response) return guarded
  const body = await parseBody(c, z.strictObject({ role: z.enum(["user", "admin"]) }))
  if (body instanceof Response) return body
  if (body.role === "user" && guarded.adminUserIds.includes(guarded.target.id)) return c.json({ code: "FIXED_ADMIN" }, 400)
  // An UPDATE that sets the same value still counts as a change, so false only means the last admin.
  if (!(await setRole(c.env.DB, guarded.actor.id, guarded.target.id, body.role))) return c.json({ code: "LAST_ADMIN" }, 400)
  return c.json({ ok: true })
})

admin.post("/users/:id/delete", async (c) => {
  const guarded = await guardAction(c, { fresh: true, notAdmin: true })
  if (guarded instanceof Response) return guarded
  const body = await parseBody(c, z.strictObject({ email: z.string().max(320) }))
  if (body instanceof Response) return body
  const user = await c.var.prisma.user.findUnique({ where: { id: guarded.target.id }, select: { email: true } })
  if (!user || user.email !== body.email.trim().toLowerCase()) return c.json({ code: "CONFIRMATION_MISMATCH" }, 400)
  await deleteUser(c.env.DB, guarded.actor.id, guarded.target.id, guarded.target.username)
  return c.json({ ok: true })
})

admin.get("/legal", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  return c.json({ pages: await allLegalPages(c.var.prisma) })
})

admin.post("/legal/:kind/:locale", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  const kind = c.req.param("kind")
  const locale = c.req.param("locale")
  if (!isLegalKind(kind) || !isLocale(locale)) return c.json({ code: "NOT_FOUND" }, 404)
  // Up to four bytes per character in UTF-8, plus the JSON around it.
  const body = await parseBody(c, z.strictObject({ body: z.string().max(LEGAL_MAX_CHARS) }), LEGAL_MAX_CHARS * 4 + 1024)
  if (body instanceof Response) return body
  await saveLegalPage(c.env.DB, guarded.actor.id, kind, locale, body.body.trim())
  return c.json({ ok: true })
})
