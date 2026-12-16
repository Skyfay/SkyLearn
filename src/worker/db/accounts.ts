import type { PrismaClient } from "./client"

// Account data that Better Auth does not manage itself: setup state, username, recovery codes,
// and the multi-table changes when the sign-in method changes. Changes that must happen together
// run as one D1 batch (atomic; D1 has no transactions). The SQL is plain and portable.

export interface SignInMethods {
  hasPassword: boolean
  passkeyCount: number
  hasSkyAuth: boolean
}

export async function findSignInMethods(prisma: PrismaClient, userId: string): Promise<SignInMethods> {
  const [accounts, passkeyCount] = await Promise.all([
    prisma.account.findMany({ where: { userId }, select: { providerId: true, password: true } }),
    prisma.passkey.count({ where: { userId } }),
  ])
  return {
    hasPassword: accounts.some((a) => a.providerId === "credential" && !!a.password),
    passkeyCount,
    hasSkyAuth: accounts.some((a) => a.providerId === "skyauth"),
  }
}

/** Provider of one of the user's account rows, or null if the row is not theirs. */
export async function findAccountProvider(prisma: PrismaClient, userId: string, accountRowId: string): Promise<string | null> {
  const row = await prisma.account.findFirst({ where: { id: accountRowId, userId }, select: { providerId: true } })
  return row?.providerId ?? null
}

export async function findUserByEmail(prisma: PrismaClient, email: string) {
  return prisma.user.findUnique({
    where: { email: email.toLowerCase() },
    select: { id: true, onboardingCompleted: true, banned: true },
  })
}

export async function findUserProfile(prisma: PrismaClient, userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, username: true, usernameChangedAt: true, onboardingCompleted: true, twoFactorEnabled: true },
  })
}

export async function isUsernameTaken(prisma: PrismaClient, username: string, exceptUserId?: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { username }, select: { id: true } })
  return !!user && user.id !== exceptUserId
}

/** Sets the username; "taken" when another account holds it (unique index, so no race). */
export async function saveUsername(
  prisma: PrismaClient,
  userId: string,
  username: string,
  countsAsChange: boolean,
): Promise<"ok" | "taken"> {
  try {
    await prisma.user.update({
      where: { id: userId },
      data: { username, name: username, ...(countsAsChange ? { usernameChangedAt: new Date() } : {}) },
    })
    return "ok"
  } catch (error) {
    if (isUniqueViolation(error)) return "taken"
    throw error
  }
}

/** Sets or replaces the password hash (Better Auth's "credential" account). */
export async function storePasswordHash(prisma: PrismaClient, userId: string, hash: string): Promise<void> {
  const existing = await prisma.account.findFirst({ where: { userId, providerId: "credential" }, select: { id: true } })
  if (existing) {
    await prisma.account.update({ where: { id: existing.id }, data: { password: hash, updatedAt: new Date() } })
  } else {
    await prisma.account.create({
      data: { id: crypto.randomUUID(), userId, accountId: userId, providerId: "credential", password: hash },
    })
  }
}

// ── Recovery codes ──────────────────────────────────────────────────

export async function countUnusedRecoveryCodes(prisma: PrismaClient, userId: string): Promise<number> {
  return prisma.recoveryCode.count({ where: { userId, usedAt: null } })
}

/** Replaces all recovery codes of a user with new ones (only their HMACs are stored). */
export async function replaceRecoveryCodes(db: D1Database, userId: string, codeHashes: string[]): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM "recovery_code" WHERE "user_id" = ?').bind(userId),
    ...codeHashes.map((hash) =>
      db
        .prepare('INSERT INTO "recovery_code" ("id", "user_id", "code_hash", "created_at") VALUES (?, ?, ?, ?)')
        .bind(crypto.randomUUID(), userId, hash, new Date().toISOString()),
    ),
  ])
}

/**
 * Marks the code as used if it belongs to the user and is unused. Returns false otherwise.
 * The conditional update makes a code single-use even under parallel requests.
 */
export async function consumeRecoveryCode(prisma: PrismaClient, userId: string, codeHash: string): Promise<boolean> {
  const { count } = await prisma.recoveryCode.updateMany({
    where: { codeHash, userId, usedAt: null },
    data: { usedAt: new Date() },
  })
  return count === 1
}

// ── Changing the sign-in method ─────────────────────────────────────

/**
 * A passkey replaces the password: removes the password, the TOTP secret and backup codes, and
 * signs out every other session. Runs only after the new passkey is stored.
 */
export async function switchToPasskey(db: D1Database, userId: string, keepSessionToken: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM "account" WHERE "user_id" = ? AND "provider_id" = \'credential\'').bind(userId),
    db.prepare('DELETE FROM "two_factor" WHERE "user_id" = ?').bind(userId),
    db.prepare('UPDATE "user" SET "two_factor_enabled" = false WHERE "id" = ?').bind(userId),
    db.prepare('DELETE FROM "session" WHERE "user_id" = ? AND "token" <> ?').bind(userId, keepSessionToken),
  ])
}

/**
 * Ends a recovery: keeps only the credential created during it (a passkey or a password; a linked
 * SkyAuth account stays), and signs out every other session.
 */
export async function finishRecovery(
  db: D1Database,
  userId: string,
  keep: { passkeyIds: string[]; password: boolean },
  keepSessionToken: string,
): Promise<void> {
  const statements: D1PreparedStatement[] = []
  const placeholders = keep.passkeyIds.map(() => "?").join(", ")
  statements.push(
    keep.passkeyIds.length
      ? db.prepare(`DELETE FROM "passkey" WHERE "user_id" = ? AND "id" NOT IN (${placeholders})`).bind(userId, ...keep.passkeyIds)
      : db.prepare('DELETE FROM "passkey" WHERE "user_id" = ?').bind(userId),
  )
  if (!keep.password) {
    statements.push(db.prepare('DELETE FROM "account" WHERE "user_id" = ? AND "provider_id" = \'credential\'').bind(userId))
  }
  statements.push(
    db.prepare('DELETE FROM "two_factor" WHERE "user_id" = ?').bind(userId),
    db.prepare('UPDATE "user" SET "two_factor_enabled" = false WHERE "id" = ?').bind(userId),
    db.prepare('DELETE FROM "session" WHERE "user_id" = ? AND "token" <> ?').bind(userId, keepSessionToken),
  )
  await db.batch(statements)
}

/** Passkeys created after a point in time (the start of a recovery session). */
export async function findPasskeysCreatedAfter(prisma: PrismaClient, userId: string, after: Date): Promise<string[]> {
  const rows = await prisma.passkey.findMany({ where: { userId, createdAt: { gt: after } }, select: { id: true } })
  return rows.map((r) => r.id)
}

export async function findPasswordUpdatedAt(prisma: PrismaClient, userId: string): Promise<Date | null> {
  const account = await prisma.account.findFirst({
    where: { userId, providerId: "credential", password: { not: null } },
    select: { updatedAt: true },
  })
  return account?.updatedAt ?? null
}

/** Marks setup as done and lifts the restriction of the session that finished it. */
export async function completeSetup(db: D1Database, userId: string, sessionToken: string): Promise<void> {
  await db.batch([
    db.prepare('UPDATE "user" SET "onboarding_completed" = true WHERE "id" = ?').bind(userId),
    db.prepare('UPDATE "session" SET "restriction" = NULL WHERE "token" = ? AND "user_id" = ?').bind(sessionToken, userId),
  ])
}

export async function touchLastLogin(prisma: PrismaClient, userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } })
}

// ── Clean-up (cron) ─────────────────────────────────────────────────

/** Deletes accounts whose setup is still open 24 hours after registration (and all their rows). */
export async function deleteUnfinishedAccounts(prisma: PrismaClient, olderThan: Date): Promise<number> {
  const { count } = await prisma.user.deleteMany({ where: { onboardingCompleted: false, createdAt: { lt: olderThan } } })
  return count
}

export async function deleteExpiredAuthRows(prisma: PrismaClient, now: Date): Promise<{ sessions: number; verifications: number; rateLimits: number }> {
  const [sessions, verifications, rateLimits] = await Promise.all([
    prisma.session.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.verification.deleteMany({ where: { expiresAt: { lt: now } } }),
    prisma.rateLimit.deleteMany({ where: { lastRequest: { lt: BigInt(now.getTime() - 86_400_000) } } }),
  ])
  return { sessions: sessions.count, verifications: verifications.count, rateLimits: rateLimits.count }
}

function isUniqueViolation(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false
  const e = error as { code?: unknown; message?: unknown }
  return e.code === "P2002" || (typeof e.message === "string" && e.message.includes("UNIQUE constraint failed"))
}
