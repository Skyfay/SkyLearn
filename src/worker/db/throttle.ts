import type { PrismaClient } from "./client"

// Fixed-window counters for limits that are not per IP: per email address, per account.
// One atomic statement per hit (INSERT … ON CONFLICT … RETURNING is valid SQLite and PostgreSQL),
// so parallel requests cannot all read a stale count.

export interface ThrottleResult {
  allowed: boolean
  /** Seconds until the window resets; 0 when allowed. */
  retryAfter: number
}

/** Counts one attempt and says whether it is within `limit` per `windowSeconds`. */
export async function hitThrottle(
  prisma: PrismaClient,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<ThrottleResult> {
  const now = Date.now()
  const expired = now - windowSeconds * 1000
  const rows = await prisma.$queryRaw<{ count: number | bigint; window_start: number | bigint }[]>`
    INSERT INTO "throttle" ("key", "count", "window_start") VALUES (${key}, 1, ${now})
    ON CONFLICT ("key") DO UPDATE SET
      "count" = CASE WHEN "throttle"."window_start" <= ${expired} THEN 1 ELSE "throttle"."count" + 1 END,
      "window_start" = CASE WHEN "throttle"."window_start" <= ${expired} THEN ${now} ELSE "throttle"."window_start" END
    RETURNING "count", "window_start"`
  const row = rows[0]
  if (!row) return { allowed: true, retryAfter: 0 }
  return result(Number(row.count), Number(row.window_start), limit, windowSeconds, now)
}

/** Reads a counter without counting: is another attempt still allowed? */
export async function peekThrottle(
  prisma: PrismaClient,
  key: string,
  limit: number,
  windowSeconds: number,
): Promise<ThrottleResult> {
  const now = Date.now()
  const row = await prisma.throttle.findUnique({ where: { key } })
  if (!row || Number(row.windowStart) <= now - windowSeconds * 1000) return { allowed: true, retryAfter: 0 }
  return result(row.count + 1, Number(row.windowStart), limit, windowSeconds, now)
}

export async function clearThrottle(prisma: PrismaClient, key: string): Promise<void> {
  await prisma.throttle.deleteMany({ where: { key } })
}

/** Removes counters whose window ended more than a day ago (cron). */
export async function deleteStaleThrottles(prisma: PrismaClient): Promise<number> {
  const { count } = await prisma.throttle.deleteMany({ where: { windowStart: { lt: BigInt(Date.now() - 86_400_000) } } })
  return count
}

function result(count: number, windowStart: number, limit: number, windowSeconds: number, now: number): ThrottleResult {
  if (count <= limit) return { allowed: true, retryAfter: 0 }
  return { allowed: false, retryAfter: Math.max(1, Math.ceil((windowStart + windowSeconds * 1000 - now) / 1000)) }
}
