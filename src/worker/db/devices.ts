// Browsers an account signed in from before (known_device), for the new-device mail
// (src/worker/auth/sign-in-alerts.ts). A browser is known by a random cookie; only its hash is stored.

/** How many browsers an account remembers; the ones not seen for longest are forgotten first. */
export const KNOWN_DEVICES_PER_USER = 30

/** Whether the account knows this browser; if so, notes that it was seen now. */
export async function touchKnownDevice(db: D1Database, userId: string, tokenHash: string, now = new Date()): Promise<boolean> {
  const result = await db
    .prepare('UPDATE "known_device" SET "last_seen_at" = ? WHERE "user_id" = ? AND "token_hash" = ?')
    .bind(now.toISOString(), userId, tokenHash)
    .run()
  return (result.meta.changes ?? 0) > 0
}

/** Whether the account knows this browser, without noting that it was seen. */
export async function isKnownDevice(db: D1Database, userId: string, tokenHash: string): Promise<boolean> {
  const row = await db.prepare('SELECT 1 AS "known" FROM "known_device" WHERE "user_id" = ? AND "token_hash" = ?').bind(userId, tokenHash).first()
  return row !== null
}

export async function countKnownDevices(db: D1Database, userId: string): Promise<number> {
  const row = await db.prepare('SELECT COUNT(*) AS "count" FROM "known_device" WHERE "user_id" = ?').bind(userId).first<{ count: number }>()
  return Number(row?.count ?? 0)
}

/** Remembers a browser for the account and forgets the oldest beyond KNOWN_DEVICES_PER_USER. */
export async function rememberDevice(db: D1Database, userId: string, tokenHash: string, userAgent: string | null, now = new Date()): Promise<void> {
  const at = now.toISOString()
  await db.batch([
    db
      .prepare(
        'INSERT INTO "known_device" ("user_id", "token_hash", "user_agent", "created_at", "last_seen_at") VALUES (?, ?, ?, ?, ?) ' +
          'ON CONFLICT ("user_id", "token_hash") DO UPDATE SET "last_seen_at" = excluded."last_seen_at"',
      )
      .bind(userId, tokenHash, userAgent?.slice(0, 512) ?? null, at, at),
    db
      .prepare(
        'DELETE FROM "known_device" WHERE "user_id" = ? AND "token_hash" NOT IN ' +
          '(SELECT "token_hash" FROM "known_device" WHERE "user_id" = ? ORDER BY "last_seen_at" DESC LIMIT ?)',
      )
      .bind(userId, userId, KNOWN_DEVICES_PER_USER),
  ])
}

/** What the new-device mail needs about the account: where to send it, its name, language and time zone. */
export async function findAlertRecipient(db: D1Database, userId: string) {
  return db
    .prepare(
      'SELECT u."email", u."username", u."locale", n."timezone", n."locale" AS "notify_locale" FROM "user" u ' +
        'LEFT JOIN "notification_setting" n ON n."user_id" = u."id" WHERE u."id" = ?',
    )
    .bind(userId)
    .first<{ email: string; username: string | null; locale: string | null; timezone: string | null; notify_locale: string | null }>()
}
