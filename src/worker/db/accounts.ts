import type { PrismaClient } from "./client"

// Account data that Better Auth does not manage itself: setup state, username, recovery codes,
// and the multi-table changes when the sign-in method changes. Changes that must happen together
// run as one D1 batch (atomic; D1 has no transactions). The SQL is plain and portable.

/** Better Auth's provider id of the password row; every other account row is an OpenID Connect link. */
export const CREDENTIAL_PROVIDER = "credential"

export interface SignInMethods {
  hasPassword: boolean
  passkeyCount: number
  /** OpenID Connect providers linked to the account (ids, also of providers no longer configured). */
  linkedProviders: string[]
}

export async function findSignInMethods(prisma: PrismaClient, userId: string): Promise<SignInMethods> {
  const [accounts, passkeyCount] = await Promise.all([
    prisma.account.findMany({ where: { userId }, select: { providerId: true, password: true } }),
    prisma.passkey.count({ where: { userId } }),
  ])
  return {
    hasPassword: accounts.some((a) => a.providerId === CREDENTIAL_PROVIDER && !!a.password),
    passkeyCount,
    linkedProviders: accounts.filter((a) => a.providerId !== CREDENTIAL_PROVIDER).map((a) => a.providerId),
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

/** What decides whether a new session may exist and its restriction (setup or recovery). */
export async function findSessionState(prisma: PrismaClient, userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { onboardingCompleted: true, recoveryStartedAt: true, authEpoch: true, banned: true, banExpires: true },
  })
}

/** The account's auth epoch (see startRecovery and resetUnfinishedAccount); null if it is gone. */
export async function findAuthEpoch(prisma: PrismaClient, userId: string): Promise<number | null> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { authEpoch: true } })
  return user?.authEpoch ?? null
}

/** Auth epoch of the account behind a passkey credential id (passkey sign-in). */
export async function findAuthEpochByPasskey(prisma: PrismaClient, credentialId: string) {
  const row = await prisma.passkey.findFirst({ where: { credentialID: credentialId }, select: { userId: true, user: { select: { authEpoch: true } } } })
  return row ? { userId: row.userId, authEpoch: row.user.authEpoch } : null
}

/** Auth epoch of the account behind an email address (password sign-in). */
export async function findAuthEpochByEmail(prisma: PrismaClient, email: string) {
  const row = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, select: { id: true, authEpoch: true } })
  return row ? { userId: row.id, authEpoch: row.authEpoch } : null
}

/**
 * A request that stored a sign-in method finds that every method was removed while it ran
 * (recovery or email-code resume): the method belongs to the holder who was locked out. Removes
 * the methods added or changed since the request started, then raises the auth epoch again and
 * signs out every session, so a session that already signed in with that method in between is
 * cut off as well. Under such a race the new holder may have to start the recovery or the email
 * code again; nothing of the old holder survives.
 */
export async function evictStaleWrites(prisma: PrismaClient, db: D1Database, userId: string, since: Date): Promise<void> {
  await prisma.passkey.deleteMany({ where: { userId, createdAt: { gte: since } } })
  await prisma.account.deleteMany({ where: { userId, OR: [{ createdAt: { gte: since } }, { updatedAt: { gte: since } }] } })
  await db.batch([
    db.prepare('UPDATE "user" SET "auth_epoch" = "auth_epoch" + 1 WHERE "id" = ?').bind(userId),
    db.prepare('DELETE FROM "session" WHERE "user_id" = ?').bind(userId),
    db.prepare('DELETE FROM "known_device" WHERE "user_id" = ? AND "created_at" >= ?').bind(userId, since.toISOString()),
  ])
}

export async function deleteSession(prisma: PrismaClient, token: string): Promise<void> {
  await prisma.session.deleteMany({ where: { token } })
}

/** Whether the account is linked to this provider (checked after a provider sign-in created its session). */
export async function hasProviderLink(prisma: PrismaClient, userId: string, providerId: string): Promise<boolean> {
  return (await prisma.account.count({ where: { userId, providerId } })) > 0
}

export async function findUserProfile(prisma: PrismaClient, userId: string) {
  return prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, username: true, usernameChangedAt: true, onboardingCompleted: true, twoFactorEnabled: true, locale: true, theme: true, accent: true },
  })
}

/** Stores the language, theme and/or accent the person picked; fields left out stay as they are. */
export async function saveAppearance(prisma: PrismaClient, userId: string, changes: { locale?: string | null; theme?: string; accent?: string | null }): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: changes })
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

/**
 * Replaces all recovery codes of a user with new ones (only their HMACs are stored). Only while
 * the requesting session still exists under the account's current auth epoch, so a request that
 * was running when a recovery started cannot hand its caller fresh codes. Returns false otherwise.
 */
export async function replaceRecoveryCodes(db: D1Database, userId: string, codeHashes: string[], sessionToken: string): Promise<boolean> {
  const current = 'EXISTS (SELECT 1 FROM "session" WHERE "token" = ? AND "user_id" = ? AND "auth_epoch" = (SELECT "auth_epoch" FROM "user" WHERE "id" = ?))'
  const results = await db.batch([
    db.prepare(`DELETE FROM "recovery_code" WHERE "user_id" = ? AND ${current}`).bind(userId, sessionToken, userId, userId),
    ...codeHashes.map((hash) =>
      db
        .prepare(`INSERT INTO "recovery_code" ("id", "user_id", "code_hash", "created_at") SELECT ?, ?, ?, ? WHERE ${current}`)
        .bind(crypto.randomUUID(), userId, hash, new Date().toISOString(), sessionToken, userId, userId),
    ),
  ])
  return results.slice(1).every((r) => r.meta.changes === 1)
}

/**
 * Marks the code as used if it belongs to the user and is unused. Returns false otherwise.
 * One conditional UPDATE, so a code is single-use even under parallel requests.
 */
export async function consumeRecoveryCode(db: D1Database, userId: string, codeHash: string): Promise<boolean> {
  const result = await db
    .prepare('UPDATE "recovery_code" SET "used_at" = ? WHERE "code_hash" = ? AND "user_id" = ? AND "used_at" IS NULL')
    .bind(new Date().toISOString(), codeHash, userId)
    .run()
  return result.meta.changes === 1
}

// ── Changing the sign-in method ─────────────────────────────────────

/** "Remember this device" rows of the two-factor plugin (verification table, value = user id). */
function deleteTrustedDevices(db: D1Database, userId: string): D1PreparedStatement {
  return db.prepare('DELETE FROM "verification" WHERE "identifier" LIKE \'trust-device-%\' AND "value" = ?').bind(userId)
}

function removeTwoFactor(db: D1Database, userId: string): D1PreparedStatement[] {
  return [
    db.prepare('DELETE FROM "two_factor" WHERE "user_id" = ?').bind(userId),
    db.prepare('UPDATE "user" SET "two_factor_enabled" = false WHERE "id" = ?').bind(userId),
    deleteTrustedDevices(db, userId),
    // Pending sign-in challenges (two_factor cookie → "2fa-<random>" row, value = user id).
    db.prepare('DELETE FROM "verification" WHERE "identifier" LIKE \'2fa-%\' AND "value" = ?').bind(userId),
  ]
}

/** After a password change or turning off two-factor: remembered devices ask for the code again. */
export async function forgetTrustedDevices(db: D1Database, userId: string): Promise<void> {
  await deleteTrustedDevices(db, userId).run()
}

/**
 * A passkey replaces the password: removes the password, the TOTP secret, backup codes and
 * remembered devices, and signs out every other session. Runs only after the new passkey is stored.
 */
export async function switchToPasskey(db: D1Database, userId: string, keepSessionToken: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM "account" WHERE "user_id" = ? AND "provider_id" = \'credential\'').bind(userId),
    ...removeTwoFactor(db, userId),
    db.prepare('DELETE FROM "session" WHERE "user_id" = ? AND "token" <> ?').bind(userId, keepSessionToken),
  ])
}

/**
 * Starts a recovery after a valid recovery code: every old way in is removed at once (passkeys,
 * password, provider links, two-factor, remembered devices, sessions), and new sessions of this
 * account stay restricted to recovery until finish-setup. Runs before the recovery session exists.
 */
export async function startRecovery(db: D1Database, userId: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM "passkey" WHERE "user_id" = ?').bind(userId),
    db.prepare('DELETE FROM "account" WHERE "user_id" = ?').bind(userId),
    ...removeTwoFactor(db, userId),
    db.prepare('DELETE FROM "session" WHERE "user_id" = ?').bind(userId),
    // Devices of the old holder stop getting pushes; the new holder subscribes again.
    db.prepare('DELETE FROM "push_subscription" WHERE "user_id" = ?').bind(userId),
    // Browsers of the old holder are no longer known, so their next sign-in mails the new holder.
    db.prepare('DELETE FROM "known_device" WHERE "user_id" = ?').bind(userId),
    db
      .prepare('UPDATE "user" SET "recovery_started_at" = ?, "auth_epoch" = "auth_epoch" + 1 WHERE "id" = ?')
      .bind(new Date().toISOString(), userId),
  ])
}

/**
 * The email code resumes an unfinished setup: whoever started it before (perhaps someone else
 * with this address) loses everything they added, and only the session that proved the email
 * stays.
 */
export async function resetUnfinishedAccount(db: D1Database, userId: string, keepSessionToken: string): Promise<void> {
  await db.batch([
    db.prepare('DELETE FROM "passkey" WHERE "user_id" = ?').bind(userId),
    db.prepare('DELETE FROM "account" WHERE "user_id" = ?').bind(userId),
    db.prepare('DELETE FROM "recovery_code" WHERE "user_id" = ?').bind(userId),
    ...removeTwoFactor(db, userId),
    db.prepare('DELETE FROM "session" WHERE "user_id" = ? AND "token" <> ?').bind(userId, keepSessionToken),
    db
      .prepare('UPDATE "user" SET "username" = NULL, "name" = \'\', "username_changed_at" = NULL WHERE "id" = ? AND "onboarding_completed" = false')
      .bind(userId),
    db.prepare('UPDATE "user" SET "auth_epoch" = "auth_epoch" + 1 WHERE "id" = ?').bind(userId),
    db.prepare('UPDATE "session" SET "auth_epoch" = (SELECT "auth_epoch" FROM "user" WHERE "id" = ?) WHERE "token" = ?').bind(userId, keepSessionToken),
  ])
}

/**
 * Ends setup or recovery: marks the account as finished, lifts the restriction of the session
 * that finished it and signs out every other session. Does nothing (returns false) when the
 * session no longer exists or belongs to an older auth epoch, for example because the email code
 * resumed the setup or a recovery started while the request ran.
 */
export async function completeSetup(db: D1Database, userId: string, sessionToken: string): Promise<boolean> {
  const current = '"token" = ? AND "user_id" = ? AND "auth_epoch" = (SELECT "auth_epoch" FROM "user" WHERE "id" = ?)'
  const [finished] = await db.batch([
    db
      .prepare(`UPDATE "user" SET "onboarding_completed" = true, "recovery_started_at" = NULL WHERE "id" = ? AND EXISTS (SELECT 1 FROM "session" WHERE ${current})`)
      .bind(userId, sessionToken, userId, userId),
    db.prepare(`UPDATE "session" SET "restriction" = NULL WHERE ${current}`).bind(sessionToken, userId, userId),
    db
      .prepare(`DELETE FROM "session" WHERE "user_id" = ? AND "token" <> ? AND EXISTS (SELECT 1 FROM "session" WHERE ${current})`)
      .bind(userId, sessionToken, sessionToken, userId, userId),
  ])
  return finished.meta.changes === 1
}

/**
 * The first account of an instance becomes admin: only while no account has the role yet and no
 * other account has finished its setup, in one statement, so two registrations at the same moment
 * cannot both get it. An unfinished first account that the clean-up removes passes the role on to
 * the next registration; once a finished account exists, only an admin hands out the role.
 */
export async function grantAdminToFirstUser(db: D1Database, userId: string): Promise<void> {
  await db
    .prepare(
      'UPDATE "user" SET "role" = \'admin\' WHERE "id" = ? AND NOT EXISTS (SELECT 1 FROM "user" WHERE "role" = \'admin\') AND NOT EXISTS (SELECT 1 FROM "user" WHERE "id" <> ? AND "onboarding_completed" = true)',
    )
    .bind(userId, userId)
    .run()
}

/**
 * Whether the instance has its owner: an admin, or an account that finished its setup. Until then
 * anyone may register even with REGISTRATION_ENABLED "false", so a new instance can get its first admin.
 */
export async function instanceHasOwner(db: D1Database): Promise<boolean> {
  const row = await db
    .prepare('SELECT EXISTS (SELECT 1 FROM "user" WHERE "role" = \'admin\' OR "onboarding_completed" = true) AS owned')
    .first<{ owned: number }>()
  return !!row?.owned
}

/** REGISTRATION_ENABLED "false" stops new accounts once the instance has its owner; anything else keeps it open. */
export async function registrationOpen(env: Env): Promise<boolean> {
  if ((env.REGISTRATION_ENABLED as string) !== "false") return true
  return !(await instanceHasOwner(env.DB))
}

export async function touchLastLogin(prisma: PrismaClient, userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } })
}

// ── Clean-up (cron) ─────────────────────────────────────────────────

/**
 * Deletes accounts whose setup is still open 24 hours after registration (and all their rows),
 * which also frees their username and email. An account with a session created or refreshed in the
 * last hour is left for the next run, so a setup being finished right now is not deleted under it.
 */
export async function deleteUnfinishedAccounts(prisma: PrismaClient, olderThan: Date, now = new Date()): Promise<number> {
  const { count } = await prisma.user.deleteMany({
    where: {
      onboardingCompleted: false,
      createdAt: { lt: olderThan },
      sessions: { none: { updatedAt: { gt: new Date(now.getTime() - 3_600_000) } } },
    },
  })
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
