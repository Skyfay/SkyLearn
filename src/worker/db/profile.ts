import { readSections, type ProfileSections, type ProfileSettings } from "@shared/profile"
import { normalizeUsername } from "@shared/username"
import type { PrismaClient } from "./client"
import { toState, type StoredCard } from "./learning"

// Public profile data: the owner's settings and hint state, and what a visitor's request may read.
// The account of a public profile has finished its setup, is not banned and has switched the
// profile on; every other case looks exactly like a name nobody has.

/** Days of daily totals read for a profile: about three years, as the statistics page. */
const MAX_DAYS = 1100

export interface StoredProfile extends ProfileSettings {
  hintSnoozedAt: Date | null
  hintDismissed: boolean
}

export async function findProfileSettings(prisma: PrismaClient, userId: string): Promise<StoredProfile> {
  const row = await prisma.publicProfile.findUnique({ where: { userId } })
  return {
    enabled: row?.enabled ?? false,
    indexable: row?.indexable ?? false,
    sections: readSections(row?.sections),
    hintSnoozedAt: row?.hintSnoozedAt ?? null,
    hintDismissed: row?.hintDismissed ?? false,
  }
}

export async function saveProfileSettings(prisma: PrismaClient, userId: string, settings: ProfileSettings): Promise<void> {
  const data = { enabled: settings.enabled, indexable: settings.indexable, sections: JSON.stringify(settings.sections satisfies ProfileSections) }
  await prisma.publicProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data })
}

/** "Later" snoozes the share hint until the next diamond; "never" turns it off for good. */
export async function saveShareHint(prisma: PrismaClient, userId: string, action: "later" | "never", now: Date): Promise<void> {
  const data = action === "never" ? { hintDismissed: true } : { hintSnoozedAt: now }
  await prisma.publicProfile.upsert({ where: { userId }, create: { userId, ...data }, update: data })
}

/** When the learner last earned a diamond (a best of 100 %), or null. */
export async function lastDiamondAt(prisma: PrismaClient, userId: string): Promise<Date | null> {
  const row = await prisma.personalBest.findFirst({
    where: { userId, filterHash: "", format: "time-trial", scorePercent: { gte: 100 } },
    orderBy: { achievedAt: "desc" },
    select: { achievedAt: true },
  })
  return row?.achievedAt ?? null
}

export interface PublicOwner {
  id: string
  username: string
  createdAt: Date
  indexable: boolean
  sections: ProfileSections
  updatedAt: Date
}

/** The owner of a public profile by username, or null for unknown, private, unfinished and banned accounts alike. */
export async function findPublicOwner(prisma: PrismaClient, username: string, now: Date): Promise<PublicOwner | null> {
  const name = normalizeUsername(username)
  if (!name || name.length > 64) return null
  const user = await prisma.user.findUnique({
    where: { username: name },
    select: {
      id: true,
      username: true,
      createdAt: true,
      onboardingCompleted: true,
      banned: true,
      banExpires: true,
      publicProfile: { select: { enabled: true, indexable: true, sections: true, updatedAt: true } },
    },
  })
  if (!user?.username || !user.onboardingCompleted || !user.publicProfile?.enabled) return null
  if (user.banned && (!user.banExpires || user.banExpires > now)) return null
  return {
    id: user.id,
    username: user.username,
    createdAt: user.createdAt,
    indexable: user.publicProfile.indexable,
    sections: readSections(user.publicProfile.sections),
    updatedAt: user.publicProfile.updatedAt,
  }
}

/** Usernames of the public profiles that may be indexed, for the sitemap. */
export async function listIndexableProfiles(prisma: PrismaClient, now: Date): Promise<{ username: string; updatedAt: Date }[]> {
  const rows = await prisma.publicProfile.findMany({
    where: {
      enabled: true,
      indexable: true,
      user: { onboardingCompleted: true, username: { not: null }, OR: [{ banned: { not: true } }, { banExpires: { lte: now } }] },
    },
    select: { updatedAt: true, user: { select: { username: true } } },
    orderBy: { updatedAt: "desc" },
    take: 10_000,
  })
  return rows.filter((row) => row.user.username).map((row) => ({ username: row.user.username!, updatedAt: row.updatedAt }))
}

/** What a profile is built from; only read for an owner findPublicOwner returned. */
export interface ProfileSource {
  /** Days with at least one answer, newest first, with their answer count. */
  days: { date: string; reviews: number }[]
  /** Number of days with answers and the first of them, over the whole history. */
  dayCount: number
  firstDay: string | null
  /** Best complete time trial per pack, exercise and difficulty. */
  bests: { packId: string; scorePercent: number }[]
  /** Packs with at least one stored session. */
  started: string[]
  /** Card states of the datasets asked for, keyed by dataset. */
  cards: Map<string, StoredCard[]>
  /** The learner's time zone (notification settings), for "today". */
  timezone: string | null
}

/**
 * Loads what a public profile is built from. The work is bounded by the content (packIds, the packs
 * of the content index), never by how many sessions the owner has stored: anyone can view a profile.
 */
export async function loadProfileSource(
  prisma: PrismaClient,
  userId: string,
  packIds: readonly string[],
  datasetsOf: (packs: string[]) => string[],
): Promise<ProfileSource> {
  const [days, count, first, bests, sessions, setting] = await Promise.all([
    prisma.dailyStat.findMany({ where: { userId, reviews: { gt: 0 } }, orderBy: { date: "desc" }, take: MAX_DAYS, select: { date: true, reviews: true } }),
    prisma.dailyStat.count({ where: { userId, reviews: { gt: 0 } } }),
    prisma.dailyStat.findFirst({ where: { userId, reviews: { gt: 0 } }, orderBy: { date: "asc" }, select: { date: true } }),
    prisma.personalBest.findMany({ where: { userId, filterHash: "", format: "time-trial" }, select: { packId: true, scorePercent: true } }),
    startedPacks(prisma, userId, packIds),
    prisma.notificationSetting.findUnique({ where: { userId }, select: { timezone: true } }),
  ])
  const started = sessions
  const datasets = datasetsOf(started)
  const rows = datasets.length
    ? await prisma.cardState.findMany({
        where: { userId, datasetId: { in: datasets } },
      })
    : []
  const cards = new Map<string, StoredCard[]>()
  for (const row of rows) {
    const list = cards.get(row.datasetId) ?? []
    list.push(toState(row))
    cards.set(row.datasetId, list)
  }
  return { days, dayCount: count, firstDay: first?.date ?? null, bests, started, cards, timezone: setting?.timezone ?? null }
}

/**
 * The packs with at least one stored session: one index lookup per known pack. (Prisma's `distinct`
 * would read every session of the owner and drop the duplicates in memory.)
 */
export async function startedPacks(prisma: PrismaClient, userId: string, packIds: readonly string[]): Promise<string[]> {
  if (packIds.length === 0) return []
  const rows = await prisma.$queryRaw<{ pack_id: string }[]>`
    SELECT "p"."value" AS "pack_id" FROM json_each(${JSON.stringify(packIds)}) AS "p"
    WHERE EXISTS (SELECT 1 FROM "study_session" AS "s" WHERE "s"."user_id" = ${userId} AND "s"."pack_id" = "p"."value")`
  return rows.map((row) => row.pack_id)
}
