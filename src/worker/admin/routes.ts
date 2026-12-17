import type { Context } from "hono"
import { Hono } from "hono"
import { z } from "zod"
import { ALL_LOCALES, isLegalKind, LEGAL_MAX_CHARS, LEGAL_URL_MAX_CHARS, legalUrl } from "@shared/legal"
import { isLocale } from "../../client/paraglide/runtime.js"
import type { AppEnv } from "../app"
import { FRESH_SESSION_SECONDS } from "../auth/policy"
import { currentUser, readJson, type CurrentUser } from "../current-user"
import {
  banUser,
  countActions,
  csv,
  deleteUser,
  findActionTarget,
  listUsers,
  loadAuditLog,
  loadInstanceOverview,
  loadUserDetail,
  LOG_GROUP_IDS,
  logInstanceAction,
  passwordWithoutSecondFactor,
  revokeSessions,
  setRole,
  unbanUser,
  USER_FILTERS,
  usersCsvRows,
  type LogGroup,
  type UserFilter,
} from "../db/admin"
import { allLegalPages, legalLinks, saveLegalLink, saveLegalPage } from "../db/legal"
import { instanceFromEnv } from "../html"
import { requestLocale } from "../i18n"
import { mailProviderId, type MailEnv } from "../mail/config"
import { sendMail } from "../mail/send-mail"
import { testMail } from "../mail/templates"
import { instanceStatus } from "./instance"

// The admin API. Every request checks on the server that the caller is an admin (role "admin",
// or listed in the optional ADMIN_USER_IDS fallback) with an unrestricted session of the current auth epoch; an admin who signs in
// with a password must have the authenticator app on. Changing a role and deleting an account
// also need a sign-in from the last 15 minutes. Admins never act on themselves here, and an
// account that is an admin must lose the role before it can be banned or deleted. The role is
// never taken from the last account that has it.
//
//   GET  /api/admin/overview                     figures of the instance
//   GET  /api/admin/users?q=&filter=&page=       user list
//   GET  /api/admin/users.csv                    every account's sign-in data as CSV (logged)
//   GET  /api/admin/log?group=&q=&page=          the admin log of the whole instance
//   GET  /api/admin/instance                     configuration of the instance (read only; never secrets)
//   POST /api/admin/test-mail                    a test mail to the admin's own address (logged, 5 per hour)
//   GET  /api/admin/users/:id                    one account (sign-in data, sessions, totals, audit log)
//   POST /api/admin/users/:id/ban                { reason?, days? }
//   POST /api/admin/users/:id/unban
//   POST /api/admin/users/:id/revoke-sessions    { sessionId? }  one session or all
//   POST /api/admin/users/:id/role               { role }        fresh sign-in, never from the last admin
//   POST /api/admin/users/:id/delete             { email }       fresh sign-in, the account's email as confirmation
//   GET  /api/admin/legal                        the instance's legal pages in every language, and links
//   POST /api/admin/legal/:kind/link             { url }         link the page elsewhere; empty removes the link
//   POST /api/admin/legal/:kind/:locale          { body }        Markdown ("*": every language); empty removes it

export const admin = new Hono<AppEnv>()

const MAX_BODY_BYTES = 4 * 1024
const TEST_MAILS_PER_HOUR = 5

function pageParam(value: string | undefined): number {
  return Math.min(10_000, Math.max(1, Math.floor(Number(value) || 1)))
}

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
  const query = (c.req.query("q") ?? "").slice(0, 100)
  return c.json(await listUsers(c.var.prisma, guarded.adminUserIds, { query, filter, page: pageParam(c.req.query("page")), now: Date.now() }))
})

admin.get("/users.csv", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  const rows = await usersCsvRows(c.var.prisma, guarded.adminUserIds, Date.now())
  await logInstanceAction(c.env.DB, guarded.actor.id, "export_users", { rows: rows.length - 1 })
  const date = new Date().toISOString().slice(0, 10)
  return c.body(csv(rows), 200, {
    "content-type": "text/csv; charset=utf-8",
    "content-disposition": `attachment; filename="users-${date}.csv"`,
    "cache-control": "no-store",
  })
})

admin.get("/log", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  const group = (LOG_GROUP_IDS as string[]).includes(c.req.query("group") ?? "") ? (c.req.query("group") as LogGroup) : null
  const query = (c.req.query("q") ?? "").slice(0, 100)
  return c.json(await loadAuditLog(c.var.prisma, { group, query, page: pageParam(c.req.query("page")) }))
})

admin.get("/instance", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  return c.json(await instanceStatus(c.env, c.var.prisma))
})

admin.post("/test-mail", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  const body = await parseBody(c, z.strictObject({}))
  if (body instanceof Response) return body
  let provider: string
  try {
    provider = mailProviderId(c.env as unknown as MailEnv)
  } catch {
    return c.json({ code: "MAIL_CONFIG" }, 400)
  }
  if (provider === "none") return c.json({ code: "MAIL_OFF" }, 400)
  const user = await c.var.prisma.user.findUnique({ where: { id: guarded.actor.id }, select: { email: true } })
  if (!user) return c.json({ code: "UNAUTHORIZED" }, 401)
  if ((await countActions(c.var.prisma, guarded.actor.id, "test_mail", new Date(Date.now() - 3_600_000))) >= TEST_MAILS_PER_HOUR) {
    return c.json({ code: "RATE_LIMITED" }, 429)
  }
  const ctx = { locale: requestLocale(c.req.raw), appUrl: new URL(c.env.APP_URL).origin, support: c.env.MAIL_REPLY_TO, app: instanceFromEnv(c.env).name }
  let failure: string | null = null
  try {
    await sendMail(c.env, testMail(user.email, ctx))
  } catch (error) {
    // Admins see why, so they can fix the setup; the text names no secret (the providers' errors carry status and reply).
    failure = (error instanceof Error ? error.message : String(error)).slice(0, 300)
  }
  await logInstanceAction(c.env.DB, guarded.actor.id, "test_mail", { provider, ok: !failure })
  return failure ? c.json({ code: "MAIL_FAILED", message: failure }, 502) : c.json({ ok: true, to: user.email })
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
  const [pages, links] = await Promise.all([allLegalPages(c.var.prisma), legalLinks(c.var.prisma)])
  return c.json({ pages, links })
})

admin.post("/legal/:kind/link", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  const kind = c.req.param("kind")
  if (!isLegalKind(kind)) return c.json({ code: "NOT_FOUND" }, 404)
  const body = await parseBody(c, z.strictObject({ url: z.string().max(LEGAL_URL_MAX_CHARS) }), LEGAL_URL_MAX_CHARS * 4 + 256)
  if (body instanceof Response) return body
  const raw = body.url.trim()
  const url = raw ? legalUrl(raw) : null
  if (raw && !url) return c.json({ code: "INVALID_URL" }, 400)
  await saveLegalLink(c.env.DB, guarded.actor.id, kind, url)
  return c.json({ ok: true })
})

admin.post("/legal/:kind/:locale", async (c) => {
  const guarded = await guard(c)
  if (guarded instanceof Response) return guarded
  const kind = c.req.param("kind")
  const locale = c.req.param("locale")
  if (!isLegalKind(kind) || (locale !== ALL_LOCALES && !isLocale(locale))) return c.json({ code: "NOT_FOUND" }, 404)
  // Up to four bytes per character in UTF-8, plus the JSON around it.
  const body = await parseBody(c, z.strictObject({ body: z.string().max(LEGAL_MAX_CHARS) }), LEGAL_MAX_CHARS * 4 + 1024)
  if (body instanceof Response) return body
  await saveLegalPage(c.env.DB, guarded.actor.id, kind, locale, body.body.trim())
  return c.json({ ok: true })
})
