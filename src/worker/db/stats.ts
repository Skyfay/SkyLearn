import type { PrismaClient } from "./client"

// Read-only statistics of one learner for the overview and the statistics page. Card states are
// not part of it: the client already loads them (/api/progress) and adds the answers
// still waiting on the device.

/** Days of daily totals sent at most: about three years, enough for the record streak. */
const MAX_DAYS = 1100
/** Most frequent mix-ups sent: enough to name the usual mix-up of each item on the statistics page. */
const MAX_CONFUSIONS = 200
/**
 * Newest wrong answers the mix-ups are counted from. Each request reads at most this many rows
 * through the (user, correct, answered_at) index, however long the history grows.
 */
const CONFUSION_SAMPLE = 5000

export interface DayTotals {
  date: string
  reviews: number
  correct: number
  newCards: number
  durationMs: number
}

export interface PackBest {
  packId: string
  exerciseId: string
  format: string
  difficulty: string
  scorePercent: number
  timeMs: number
  achievedAt: number
}

export interface Confusion {
  datasetId: string
  itemKey: string
  givenKey: string
  count: number
}

export interface LearnerStats {
  days: DayTotals[]
  totals: { reviews: number; correct: number; durationMs: number; sessions: number }
  bests: PackBest[]
  confusions: Confusion[]
}

export async function loadLearnerStats(prisma: PrismaClient, userId: string): Promise<LearnerStats> {
  const [days, totals, sessions, bests, confusions] = await Promise.all([
    prisma.dailyStat.findMany({ where: { userId }, orderBy: { date: "desc" }, take: MAX_DAYS }),
    prisma.dailyStat.aggregate({ where: { userId }, _sum: { reviews: true, correct: true, durationMs: true } }),
    prisma.studySession.count({ where: { userId } }),
    // Only time trials earn gems; survival bests are points and stay on their pack.
    prisma.personalBest.findMany({ where: { userId, filterHash: "", format: "time-trial" } }),
    prisma.$queryRaw<{ datasetId: string; itemKey: string; givenKey: string; count: number | bigint }[]>`
      SELECT "dataset_id" AS "datasetId", "item_key" AS "itemKey", "given_key" AS "givenKey", COUNT(*) AS "count"
      FROM (
        SELECT "dataset_id", "item_key", "given_key" FROM "review"
        WHERE "user_id" = ${userId} AND "correct" = 0
        ORDER BY "answered_at" DESC LIMIT ${CONFUSION_SAMPLE}
      )
      WHERE "given_key" IS NOT NULL AND "given_key" <> "item_key"
      GROUP BY "dataset_id", "item_key", "given_key"
      ORDER BY "count" DESC LIMIT ${MAX_CONFUSIONS}`,
  ])
  return {
    days: days.map(({ date, reviews, correct, newCards, durationMs }) => ({ date, reviews, correct, newCards, durationMs })),
    totals: {
      reviews: totals._sum.reviews ?? 0,
      correct: totals._sum.correct ?? 0,
      durationMs: totals._sum.durationMs ?? 0,
      sessions,
    },
    bests: bests.map((row) => ({
      packId: row.packId,
      exerciseId: row.exerciseId,
      format: row.format,
      difficulty: row.difficulty,
      scorePercent: row.scorePercent,
      timeMs: row.timeMs,
      achievedAt: row.achievedAt.getTime(),
    })),
    confusions: confusions.map((row) => ({ datasetId: row.datasetId, itemKey: row.itemKey, givenKey: row.givenKey, count: Number(row.count) })),
  }
}
