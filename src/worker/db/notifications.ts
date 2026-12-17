import type { AnyNotificationType, InboxItem } from "@shared/notifications"
import { cardId } from "@shared/learning/selection"
import type { PrismaClient } from "./client"

// Notification data: settings, push subscriptions and the in-app inbox. Plain Prisma calls only,
// nothing SQLite-specific.

/** Notices kept in the inbox, and how many the API sends at most. */
export const INBOX_KEEP_DAYS = 60
export const INBOX_LIMIT = 50
/** Push subscriptions per account; the oldest goes when a new browser subscribes. */
export const MAX_SUBSCRIPTIONS = 10
/** Failed deliveries in a row after which a subscription is dropped. */
export const MAX_PUSH_FAILURES = 5

export type SettingRow = NonNullable<Awaited<ReturnType<PrismaClient["notificationSetting"]["findUnique"]>>>

export function findSettings(prisma: PrismaClient, userId: string): Promise<SettingRow | null> {
  return prisma.notificationSetting.findUnique({ where: { userId } })
}

/**
 * Reports a device: creates the settings row with its time zone on first use; later only the
 * locale follows the device, so a time zone chosen in the settings stays.
 */
export async function saveContext(prisma: PrismaClient, userId: string, timezone: string, locale: string): Promise<SettingRow> {
  return prisma.notificationSetting.upsert({
    where: { userId },
    create: { userId, timezone, locale },
    update: { locale },
  })
}

export interface SettingsUpdate {
  timezone: string
  locale: string
  reminderMinute: number
  quietStart: number | null
  quietEnd: number | null
  preferences: string
}

export async function saveSettings(prisma: PrismaClient, userId: string, update: SettingsUpdate): Promise<SettingRow> {
  return prisma.notificationSetting.upsert({ where: { userId }, create: { userId, ...update }, update })
}

// ── Inbox ───────────────────────────────────────────────────────────

function toItem(row: { id: string; type: string; data: string; url: string | null; createdAt: Date; readAt: Date | null }): InboxItem {
  let data: InboxItem["data"]
  try {
    data = JSON.parse(row.data) as InboxItem["data"]
  } catch {
    data = {}
  }
  return { id: row.id, type: row.type as AnyNotificationType, data, url: row.url, createdAt: row.createdAt.getTime(), read: row.readAt !== null }
}

export async function loadInbox(prisma: PrismaClient, userId: string): Promise<{ items: InboxItem[]; unread: number }> {
  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, take: INBOX_LIMIT }),
    prisma.notification.count({ where: { userId, readAt: null } }),
  ])
  return { items: rows.map(toItem), unread }
}

export async function addNotice(
  prisma: PrismaClient,
  notice: { userId: string; type: AnyNotificationType; data: Record<string, string | number>; url: string | null; createdAt: Date },
): Promise<void> {
  await prisma.notification.create({
    data: { id: crypto.randomUUID(), userId: notice.userId, type: notice.type, data: JSON.stringify(notice.data), url: notice.url, createdAt: notice.createdAt },
  })
}

/** Marks every unread notice of the user as read. */
export async function markAllRead(prisma: PrismaClient, userId: string, now: Date): Promise<void> {
  await prisma.notification.updateMany({ where: { userId, readAt: null }, data: { readAt: now } })
}

/** Deletes one notice of the user; a notice of another account is left alone. Returns whether one was deleted. */
export async function deleteNotice(prisma: PrismaClient, userId: string, id: string): Promise<boolean> {
  const { count } = await prisma.notification.deleteMany({ where: { id, userId } })
  return count > 0
}

/** Empties the user's inbox. */
export async function deleteAllNotices(prisma: PrismaClient, userId: string): Promise<void> {
  await prisma.notification.deleteMany({ where: { userId } })
}

export async function deleteOldNotices(prisma: PrismaClient, now: Date): Promise<number> {
  const { count } = await prisma.notification.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - INBOX_KEEP_DAYS * 86_400_000) } } })
  return count
}

// ── Push subscriptions ──────────────────────────────────────────────

export interface NewSubscription {
  endpoint: string
  p256dh: string
  auth: string
  userAgent: string | null
}

/**
 * Stores a browser's subscription for the user. An endpoint belongs to one browser, so a
 * subscription another account left there moves to this one. Keeps at most MAX_SUBSCRIPTIONS.
 */
export async function saveSubscription(prisma: PrismaClient, userId: string, authEpoch: number, sub: NewSubscription): Promise<void> {
  const data = { userId, p256dh: sub.p256dh, auth: sub.auth, userAgent: sub.userAgent, authEpoch, failures: 0 }
  await prisma.pushSubscription.upsert({
    where: { endpoint: sub.endpoint },
    create: { id: crypto.randomUUID(), endpoint: sub.endpoint, ...data },
    update: data,
  })
  const rows = await prisma.pushSubscription.findMany({ where: { userId }, orderBy: { createdAt: "desc" }, select: { id: true } })
  const extra = rows.slice(MAX_SUBSCRIPTIONS).map((row) => row.id)
  if (extra.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: extra } } })
}

export async function deleteSubscription(prisma: PrismaClient, userId: string, endpoint: string): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpoint } })
}

export async function hasSubscription(prisma: PrismaClient, userId: string, endpoint: string): Promise<boolean> {
  return (await prisma.pushSubscription.count({ where: { userId, endpoint } })) > 0
}

export async function countSubscriptions(prisma: PrismaClient, userId: string): Promise<number> {
  return prisma.pushSubscription.count({ where: { userId } })
}

export type SubscriptionRow = Awaited<ReturnType<PrismaClient["pushSubscription"]["findMany"]>>[number]

/**
 * The user's subscriptions that may still be used: only those stored under the account's current
 * auth epoch. Older ones (from before a recovery) are deleted on the way.
 */
export async function usableSubscriptions(prisma: PrismaClient, userId: string): Promise<SubscriptionRow[]> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { authEpoch: true, banned: true } })
  if (!user) return []
  const rows = await prisma.pushSubscription.findMany({ where: { userId } })
  const stale = rows.filter((row) => row.authEpoch !== user.authEpoch).map((row) => row.id)
  if (stale.length) await prisma.pushSubscription.deleteMany({ where: { id: { in: stale } } })
  if (user.banned) return []
  return rows.filter((row) => row.authEpoch === user.authEpoch)
}

export async function recordPushSuccess(prisma: PrismaClient, id: string, now: Date): Promise<void> {
  await prisma.pushSubscription.updateMany({ where: { id }, data: { lastSuccessAt: now, failures: 0 } })
}

/** Counts a failed delivery; drops the subscription when it is gone or failed too often. */
export async function recordPushFailure(prisma: PrismaClient, id: string, gone: boolean): Promise<void> {
  if (gone) {
    await prisma.pushSubscription.deleteMany({ where: { id } })
    return
  }
  await prisma.pushSubscription.updateMany({ where: { id }, data: { failures: { increment: 1 } } })
  await prisma.pushSubscription.deleteMany({ where: { id, failures: { gte: MAX_PUSH_FAILURES } } })
}

// ── Daily reminder ──────────────────────────────────────────────────

/** Every settings row with the fields the reminder needs; one small row per account that has one. */
export function listReminderSettings(prisma: PrismaClient): Promise<SettingRow[]> {
  return prisma.notificationSetting.findMany({ where: { user: { onboardingCompleted: true, banned: { not: true } } } })
}

/**
 * Claims today's reminder for a user: true for exactly one caller per local date, so two cron runs
 * that overlap never send it twice.
 */
export async function claimReminder(prisma: PrismaClient, userId: string, date: string): Promise<boolean> {
  const { count } = await prisma.notificationSetting.updateMany({
    where: { userId, OR: [{ lastReminderOn: null }, { lastReminderOn: { not: date } }] },
    data: { lastReminderOn: date },
  })
  return count === 1
}

/** Cards of the user whose review is due by `now`, among `cards` (keys of cardId()). */
export async function countDueCards(prisma: PrismaClient, userId: string, now: Date, cards: ReadonlySet<string>): Promise<number> {
  if (!cards.size) return 0
  const rows = await prisma.cardState.findMany({ where: { userId, due: { lte: now } }, select: { datasetId: true, exerciseId: true, itemKey: true } })
  return rows.filter((row) => cards.has(cardId(row.datasetId, row.exerciseId, row.itemKey))).length
}

/** Local dates with answers in the last `days` days (daily_stat), newest first. */
export async function recentActiveDates(prisma: PrismaClient, userId: string, since: string): Promise<string[]> {
  const rows = await prisma.dailyStat.findMany({ where: { userId, date: { gte: since }, reviews: { gt: 0 } }, select: { date: true }, orderBy: { date: "desc" } })
  return rows.map((row) => row.date)
}
