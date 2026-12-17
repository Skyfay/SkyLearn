import type { PrismaClient } from "./client"

// The admin area: figures about the instance, the user list and one user's account, and the
// admin actions. Admins see sign-in data and totals, never single answers. Every action writes its
// row to admin_audit_log in the same D1 batch as the change itself.

const DAY_MS = 86_400_000
export const ADMIN_PAGE_SIZE = 25

export type UserFilter = "all" | "no2fa" | "banned" | "admin"
export const USER_FILTERS: readonly UserFilter[] = ["all", "no2fa", "banned", "admin"]

/** Accounts with a password and no second factor: the ones an admin may want to remind. */
const unprotected = { twoFactorEnabled: { not: true }, accounts: { some: { providerId: "credential" } } }

function filterWhere(filter: UserFilter, adminUserIds: readonly string[]) {
  switch (filter) {
    case "no2fa":
      return unprotected
    case "banned":
      return { banned: true }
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
  const [users, newThisWeek, active, withoutProtection, banned, perDay] = await Promise.all([
    prisma.user.count({ where: finished }),
    prisma.user.count({ where: { ...finished, createdAt: { gte: weekAgo } } }),
    prisma.user.count({ where: { ...finished, OR: [{ lastLoginAt: { gte: weekAgo } }, { dailyStats: { some: { date: { gte: dateOnly(now - 7 * DAY_MS) } } } }] } }),
    prisma.user.count({ where: { ...finished, ...unprotected } }),
    prisma.user.count({ where: { banned: true } }),
    prisma.dailyStat.groupBy({ by: ["date"], where: { date: { gte: since } }, _count: { _all: true } }),
  ])
  const counts = new Map(perDay.map((row) => [row.date, row._count._all]))
  const activePerDay = Array.from({ length: 14 }, (_, i) => {
    const date = dateOnly(now - (13 - i) * DAY_MS)
    return { date, users: counts.get(date) ?? 0 }
  })
  return { users, newThisWeek, active, withoutProtection, banned, activePerDay }
}

export async function listUsers(prisma: PrismaClient, adminUserIds: readonly string[], options: { query: string; filter: UserFilter; page: number }) {
  const query = options.query.trim().toLowerCase()
  const search = query ? { OR: [{ email: { contains: query } }, { username: { contains: query } }] } : {}
  const where = { AND: [search, filterWhere(options.filter, adminUserIds)] }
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
    Promise.all(USER_FILTERS.map((filter) => prisma.user.count({ where: { AND: [search, filterWhere(filter, adminUserIds)] } }))),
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
      banned: !!row.banned && (!row.banExpires || row.banExpires.getTime() > Date.now()),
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
    prisma.personalBest.findMany({ where: { userId }, select: { scorePercent: true } }),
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
