import type { PrismaClient } from "./client"

// The admin area: figures about the instance, the user list and one user's account, and the
// admin actions. Admins see sign-in data and totals, never single answers. Every action writes its
// row to admin_audit_log in the same D1 batch as the change itself.

const DAY_MS = 86_400_000
export const ADMIN_PAGE_SIZE = 25

export const LOG_PAGE_SIZE = 50
/** After this long without a sign-in a finished account counts as inactive. */
export const INACTIVE_AFTER_DAYS = 30

export type UserFilter = "all" | "no2fa" | "banned" | "admin" | "inactive" | "setup"
export const USER_FILTERS: readonly UserFilter[] = ["all", "no2fa", "banned", "admin", "inactive", "setup"]

/** Accounts with a password and no second factor: the ones an admin may want to remind. */
const unprotected = { twoFactorEnabled: { not: true }, accounts: { some: { providerId: "credential" } } }

/** A ban that still runs (one with an end date in the past no longer counts). */
function activeBan(now: number) {
  return { banned: true, OR: [{ banExpires: null }, { banExpires: { gt: new Date(now) } }] }
}

function filterWhere(filter: UserFilter, adminUserIds: readonly string[], now: number) {
  switch (filter) {
    case "inactive":
      return {
        onboardingCompleted: true,
        NOT: activeBan(now),
        OR: [{ lastLoginAt: null }, { lastLoginAt: { lt: new Date(now - INACTIVE_AFTER_DAYS * DAY_MS) } }],
      }
    case "setup":
      return { onboardingCompleted: false }
    case "no2fa":
      return unprotected
    case "banned":
      return activeBan(now)
    case "admin":
      return { OR: [{ role: "admin" }, { id: { in: [...adminUserIds] } }] }
    default:
      return {}
  }
}

const dateOnly = (ms: number) => new Date(ms).toISOString().slice(0, 10)

export async function loadInstanceOverview(prisma: PrismaClient, now: number) {
  const weekAgo = new Date(now - 7 * DAY_MS)
  const since = dateOnly(now - 13 * DAY_MS)
  const finished = { onboardingCompleted: true }
  const [users, newThisWeek, active, withoutProtection, banned, perDay, bans] = await Promise.all([
    prisma.user.count({ where: finished }),
    prisma.user.count({ where: { ...finished, createdAt: { gte: weekAgo } } }),
    prisma.user.count({ where: { ...finished, OR: [{ lastLoginAt: { gte: weekAgo } }, { dailyStats: { some: { date: { gte: dateOnly(now - 7 * DAY_MS) } } } }] } }),
    prisma.user.count({ where: { ...finished, ...unprotected } }),
    prisma.user.count({ where: activeBan(now) }),
    prisma.dailyStat.groupBy({ by: ["date"], where: { date: { gte: since } }, _count: { _all: true } }),
    prisma.user.findMany({
      where: activeBan(now),
      orderBy: { banExpires: "asc" },
      take: 3,
      select: { id: true, username: true, email: true, banExpires: true, banReason: true },
    }),
  ])
  const counts = new Map(perDay.map((row) => [row.date, row._count._all]))
  const activePerDay = Array.from({ length: 14 }, (_, i) => {
    const date = dateOnly(now - (13 - i) * DAY_MS)
    return { date, users: counts.get(date) ?? 0 }
  })
  return {
    users,
    newThisWeek,
    active,
    withoutProtection,
    banned,
    activePerDay,
    // Bans with an end date first (SQLite sorts NULL first in ascending order).
    bans: bans
      .map((row) => ({ id: row.id, name: row.username ?? row.email, expiresAt: row.banExpires?.getTime() ?? null, reason: row.banReason }))
      .sort((a, b) => (a.expiresAt ?? Infinity) - (b.expiresAt ?? Infinity)),
  }
}

export async function listUsers(prisma: PrismaClient, adminUserIds: readonly string[], options: { query: string; filter: UserFilter; page: number; now: number }) {
  const { now } = options
  const query = options.query.trim().toLowerCase()
  const search = query ? { OR: [{ email: { contains: query } }, { username: { contains: query } }] } : {}
  const where = { AND: [search, filterWhere(options.filter, adminUserIds, now)] }
  const [total, rows, counts] = await Promise.all([
    prisma.user.count({ where }),
    prisma.user.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (options.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      select: {
        id: true,
        email: true,
        username: true,
        createdAt: true,
        lastLoginAt: true,
        onboardingCompleted: true,
        role: true,
        banned: true,
        banExpires: true,
        twoFactorEnabled: true,
        accounts: { select: { providerId: true } },
        _count: { select: { passkeys: true } },
      },
    }),
    Promise.all(USER_FILTERS.map((filter) => prisma.user.count({ where: { AND: [search, filterWhere(filter, adminUserIds, now)] } }))),
  ])
  return {
    total,
    page: options.page,
    pageSize: ADMIN_PAGE_SIZE,
    counts: Object.fromEntries(USER_FILTERS.map((filter, i) => [filter, counts[i]])) as Record<UserFilter, number>,
    users: rows.map((row) => ({
      id: row.id,
      email: row.email,
      username: row.username,
      createdAt: row.createdAt.getTime(),
      lastLoginAt: row.lastLoginAt?.getTime() ?? null,
      setupDone: row.onboardingCompleted,
      admin: row.role === "admin" || adminUserIds.includes(row.id),
      banned: !!row.banned && (!row.banExpires || row.banExpires.getTime() > now),
      twoFactor: !!row.twoFactorEnabled,
      methods: {
        password: row.accounts.some((a) => a.providerId === "credential"),
        passkeys: row._count.passkeys,
        providers: row.accounts.filter((a) => a.providerId !== "credential").map((a) => a.providerId),
      },
    })),
  }
}

export async function loadUserDetail(prisma: PrismaClient, adminUserIds: readonly string[], userId: string, now: number) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      username: true,
      createdAt: true,
      lastLoginAt: true,
      onboardingCompleted: true,
      role: true,
      banned: true,
      banReason: true,
      banExpires: true,
      twoFactorEnabled: true,
      accounts: { select: { providerId: true, createdAt: true, updatedAt: true } },
    },
  })
  if (!user) return null
  const [passkeys, recoveryCodes, sessions, usage, cards, days, bests, audit] = await Promise.all([
    prisma.passkey.count({ where: { userId } }),
    prisma.recoveryCode.count({ where: { userId, usedAt: null } }),
    prisma.session.findMany({
      where: { userId, expiresAt: { gt: new Date(now) } },
      orderBy: { updatedAt: "desc" },
      select: { id: true, userAgent: true, createdAt: true, updatedAt: true },
    }),
    prisma.dailyStat.aggregate({ where: { userId }, _sum: { reviews: true } }),
    prisma.cardState.count({ where: { userId, reps: { gt: 0 } } }),
    prisma.dailyStat.findMany({ where: { userId, reviews: { gt: 0 } }, select: { date: true }, orderBy: { date: "desc" }, take: 400 }),
    prisma.personalBest.findMany({ where: { userId, format: "time-trial" }, select: { scorePercent: true } }),
    prisma.adminAuditLog.findMany({ where: { targetUserId: userId }, orderBy: { createdAt: "desc" }, take: 20 }),
  ])
  const actorIds = [...new Set(audit.map((row) => row.actorUserId))]
  const actors = actorIds.length ? await prisma.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, username: true } }) : []
  const actorName = new Map(actors.map((actor) => [actor.id, actor.username]))
  const sessionCount = await prisma.studySession.count({ where: { userId } })
  const password = user.accounts.find((a) => a.providerId === "credential")
  return {
    id: user.id,
    email: user.email,
    username: user.username,
    createdAt: user.createdAt.getTime(),
    lastLoginAt: user.lastLoginAt?.getTime() ?? null,
    setupDone: user.onboardingCompleted,
    role: user.role === "admin" ? "admin" : "user",
    fixedAdmin: adminUserIds.includes(user.id),
    banned: !!user.banned && (!user.banExpires || user.banExpires.getTime() > now),
    banReason: user.banReason,
    banExpires: user.banExpires?.getTime() ?? null,
    security: {
      password: password ? { setAt: (password.updatedAt ?? password.createdAt).getTime() } : null,
      twoFactor: !!user.twoFactorEnabled,
      passkeys,
      providers: user.accounts.filter((a) => a.providerId !== "credential").map((a) => a.providerId),
      recoveryCodes,
    },
    sessions: sessions.map((s) => ({ id: s.id, userAgent: s.userAgent, createdAt: s.createdAt.getTime(), lastSeenAt: s.updatedAt.getTime() })),
    usage: {
      reviews: usage._sum.reviews ?? 0,
      cardsLearned: cards,
      sessions: sessionCount,
      activeDates: days.map((d) => d.date),
      bestScores: bests.map((b) => b.scorePercent),
    },
    audit: audit.map((row) => ({
      id: row.id,
      action: row.action,
      actor: actorName.get(row.actorUserId) ?? null,
      detail: row.detail ? (JSON.parse(row.detail) as Record<string, unknown>) : null,
      createdAt: row.createdAt.getTime(),
    })),
  }
}

/** The target of an admin action: exists, and whether it is an admin itself. */
export async function findActionTarget(prisma: PrismaClient, adminUserIds: readonly string[], userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, username: true, role: true } })
  if (!user) return null
  return { id: user.id, username: user.username, admin: user.role === "admin" || adminUserIds.includes(user.id) }
}

function auditRow(db: D1Database, actorUserId: string, action: string, targetUserId: string, detail: Record<string, unknown>) {
  return db
    .prepare('INSERT INTO "admin_audit_log" ("id", "actor_user_id", "action", "target_user_id", "detail", "created_at") VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), actorUserId, action, targetUserId, JSON.stringify(detail), new Date().toISOString())
}

/**
 * Bans an account: sets the ban (the admin plugin refuses new sessions while it lasts), signs out
 * every session and raises the auth epoch, so a sign-in already in flight cannot outlive the ban.
 */
export async function banUser(db: D1Database, actorUserId: string, userId: string, reason: string | null, expiresAt: Date | null) {
  await db.batch([
    db
      .prepare('UPDATE "user" SET "banned" = 1, "ban_reason" = ?, "ban_expires" = ?, "auth_epoch" = "auth_epoch" + 1 WHERE "id" = ?')
      .bind(reason, expiresAt?.toISOString() ?? null, userId),
    db.prepare('DELETE FROM "session" WHERE "user_id" = ?').bind(userId),
    auditRow(db, actorUserId, "ban", userId, { reason, expiresAt: expiresAt?.getTime() ?? null }),
  ])
}

export async function unbanUser(db: D1Database, actorUserId: string, userId: string) {
  await db.batch([
    db.prepare('UPDATE "user" SET "banned" = 0, "ban_reason" = NULL, "ban_expires" = NULL WHERE "id" = ?').bind(userId),
    auditRow(db, actorUserId, "unban", userId, {}),
  ])
}

/** Signs out one session of the account, or all of them; false if the session is not the account's. */
export async function revokeSessions(db: D1Database, actorUserId: string, userId: string, sessionId: string | null): Promise<boolean> {
  if (sessionId) {
    const [deleted] = await db.batch([
      db.prepare('DELETE FROM "session" WHERE "id" = ? AND "user_id" = ?').bind(sessionId, userId),
      auditRow(db, actorUserId, "revoke_session", userId, { sessionId }),
    ])
    // The audit row stays even for a session that was already gone: the attempt is logged.
    return (deleted.meta.changes ?? 0) > 0
  }
  await db.batch([db.prepare('DELETE FROM "session" WHERE "user_id" = ?').bind(userId), auditRow(db, actorUserId, "revoke_sessions", userId, {})])
  return true
}

/**
 * Sets the role of an account. Taking the role away needs another account that keeps it, checked in
 * the same statement, so the instance never ends up without an admin in its database (the optional
 * ADMIN_USER_IDS do not count here). False when that refused the change.
 */
export async function setRole(db: D1Database, actorUserId: string, userId: string, role: "user" | "admin"): Promise<boolean> {
  const keepsAnAdmin = role === "admin" ? "" : ' AND EXISTS (SELECT 1 FROM "user" WHERE "role" = \'admin\' AND "id" <> ?)'
  const update = db.prepare(`UPDATE "user" SET "role" = ? WHERE "id" = ?${keepsAnAdmin}`)
  const [changed] = await db.batch([
    role === "admin" ? update.bind(role, userId) : update.bind(role, userId, userId),
    db
      .prepare('INSERT INTO "admin_audit_log" ("id", "actor_user_id", "action", "target_user_id", "detail", "created_at") SELECT ?, ?, ?, ?, ?, ? WHERE changes() > 0')
      .bind(crypto.randomUUID(), actorUserId, "set_role", userId, JSON.stringify({ role }), new Date().toISOString()),
  ])
  return (changed.meta.changes ?? 0) > 0
}

/** Whether the account is the only one with the admin role (it may not delete itself then). */
export async function isLastAdmin(prisma: PrismaClient, userId: string): Promise<boolean> {
  const [own, others] = await Promise.all([
    prisma.user.count({ where: { id: userId, role: "admin" } }),
    prisma.user.count({ where: { role: "admin", id: { not: userId } } }),
  ])
  return own === 1 && others === 0
}

/** Deletes the account; its sessions, sign-in methods and learning data follow (ON DELETE CASCADE). */
export async function deleteUser(db: D1Database, actorUserId: string, userId: string, username: string | null) {
  await db.batch([db.prepare('DELETE FROM "user" WHERE "id" = ?').bind(userId), auditRow(db, actorUserId, "delete_user", userId, { username })])
}

/** Whether a password account has its second factor (required for admins who sign in with a password). */
export async function passwordWithoutSecondFactor(prisma: PrismaClient, userId: string): Promise<boolean> {
  const count = await prisma.user.count({ where: { id: userId, ...unprotected } })
  return count > 0
}

// ── Audit log of the whole instance ─────────────────────────────────

/** Groups of actions an admin can filter the log by. */
export const LOG_GROUPS = {
  bans: ["ban", "unban"],
  roles: ["set_role"],
  deletions: ["delete_user"],
  sessions: ["revoke_session", "revoke_sessions"],
  instance: ["edit_page", "test_mail", "export_users"],
} as const
export type LogGroup = keyof typeof LOG_GROUPS
export const LOG_GROUP_IDS = Object.keys(LOG_GROUPS) as LogGroup[]

export interface LogEntry {
  id: string
  action: string
  actor: { id: string; name: string | null }
  /** The account an action was about; name null once it is deleted. Null for instance actions. */
  target: { id: string; name: string | null } | null
  detail: Record<string, unknown> | null
  createdAt: number
}

function parseDetail(detail: string | null): Record<string, unknown> | null {
  if (!detail) return null
  try {
    const value: unknown = JSON.parse(detail)
    return value && typeof value === "object" ? (value as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** One page of the admin log, newest first: optionally one group, or entries about accounts whose name or address matches. */
export async function loadAuditLog(prisma: PrismaClient, options: { group: LogGroup | null; query: string; page: number; pageSize?: number }) {
  const pageSize = options.pageSize ?? LOG_PAGE_SIZE
  const query = options.query.trim().toLowerCase()
  const conditions: object[] = []
  if (options.group) conditions.push({ action: { in: [...LOG_GROUPS[options.group]] } })
  if (query) {
    const matches = await prisma.user.findMany({
      where: { OR: [{ username: { contains: query } }, { email: { contains: query } }] },
      select: { id: true },
      take: 200,
    })
    const ids = matches.map((row) => row.id)
    // A deleted account keeps its name only in the detail of its delete_user entry.
    conditions.push({ OR: [{ actorUserId: { in: ids } }, { targetUserId: { in: ids } }, { action: "delete_user", detail: { contains: query } }] })
  }
  const where = conditions.length ? { AND: conditions } : {}
  const [total, rows] = await Promise.all([
    prisma.adminAuditLog.count({ where }),
    prisma.adminAuditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (options.page - 1) * pageSize, take: pageSize }),
  ])
  const ids = [...new Set(rows.flatMap((row) => [row.actorUserId, row.targetUserId]).filter((id): id is string => !!id))]
  const users = ids.length ? await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, username: true, email: true } }) : []
  const names = new Map(users.map((user) => [user.id, user.username ?? user.email]))
  const entries: LogEntry[] = rows.map((row) => {
    const detail = parseDetail(row.detail)
    const deletedName = row.action === "delete_user" && typeof detail?.username === "string" ? detail.username : null
    return {
      id: row.id,
      action: row.action,
      actor: { id: row.actorUserId, name: names.get(row.actorUserId) ?? null },
      target: row.targetUserId ? { id: row.targetUserId, name: names.get(row.targetUserId) ?? deletedName } : null,
      detail,
      createdAt: row.createdAt.getTime(),
    }
  })
  return { total, page: options.page, pageSize, entries }
}

/** Writes one audit row for an action on the instance itself (no target account). */
export async function logInstanceAction(db: D1Database, actorUserId: string, action: string, detail: Record<string, unknown>): Promise<void> {
  await db
    .prepare('INSERT INTO "admin_audit_log" ("id", "actor_user_id", "action", "target_user_id", "detail", "created_at") VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), actorUserId, action, null, JSON.stringify(detail), new Date().toISOString())
    .run()
}

/** How often an admin did an action since a moment (a simple limit for test mails). */
export async function countActions(prisma: PrismaClient, actorUserId: string, action: string, since: Date): Promise<number> {
  return prisma.adminAuditLog.count({ where: { actorUserId, action, createdAt: { gte: since } } })
}

// ── CSV export ──────────────────────────────────────────────────────

export const CSV_MAX_ROWS = 10_000

/** One CSV field: quoted, and a leading = + - @ (a spreadsheet formula) defused with an apostrophe. */
export function csvField(value: string | number | boolean | null): string {
  if (value === null) return ""
  let text = String(value)
  if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`
  return `"${text.replaceAll('"', '""')}"`
}

export function csv(rows: (string | number | boolean | null)[][]): string {
  return rows.map((row) => row.map(csvField).join(",")).join("\r\n") + "\r\n"
}

/** The user list as CSV rows (header first): sign-in data only, no learning data. */
export async function usersCsvRows(prisma: PrismaClient, adminUserIds: readonly string[], now: number) {
  const rows = await prisma.user.findMany({
    orderBy: { createdAt: "asc" },
    take: CSV_MAX_ROWS,
    select: {
      id: true,
      email: true,
      username: true,
      createdAt: true,
      lastLoginAt: true,
      onboardingCompleted: true,
      role: true,
      banned: true,
      banExpires: true,
      twoFactorEnabled: true,
      accounts: { select: { providerId: true } },
      _count: { select: { passkeys: true } },
    },
  })
  const iso = (date: Date | null) => date?.toISOString() ?? null
  return [
    ["id", "username", "email", "created_at", "last_login_at", "setup_done", "admin", "banned", "ban_expires", "password", "passkeys", "two_factor", "providers"],
    ...rows.map((row) => [
      row.id,
      row.username,
      row.email,
      iso(row.createdAt),
      iso(row.lastLoginAt),
      row.onboardingCompleted,
      row.role === "admin" || adminUserIds.includes(row.id),
      !!row.banned && (!row.banExpires || row.banExpires.getTime() > now),
      iso(row.banExpires),
      row.accounts.some((a) => a.providerId === "credential"),
      row._count.passkeys,
      !!row.twoFactorEnabled,
      row.accounts.filter((a) => a.providerId !== "credential").map((a) => a.providerId).join(" "),
    ]),
  ]
}

// ── Figures for the instance page ───────────────────────────────────

/** Accounts linked to each sign-in provider id (OpenID Connect). */
export async function countProviderLinks(prisma: PrismaClient): Promise<Record<string, number>> {
  const rows = await prisma.account.groupBy({ by: ["providerId"], where: { providerId: { not: "credential" } }, _count: { _all: true } })
  return Object.fromEntries(rows.map((row) => [row.providerId, row._count._all]))
}

export async function countPushSubscriptions(prisma: PrismaClient): Promise<number> {
  return prisma.pushSubscription.count()
}

/** The newest migration Wrangler applied, or null where the table is not there. */
export async function latestMigration(db: D1Database): Promise<string | null> {
  try {
    const row = await db.prepare('SELECT "name" FROM "d1_migrations" ORDER BY "id" DESC LIMIT 1').first<{ name: string }>()
    return row?.name ?? null
  } catch {
    return null
  }
}
