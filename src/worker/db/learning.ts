import { gemTier, type GemTier } from "@shared/awards"
import { affectsSchedule } from "@shared/learning/rating"
import { applyAnswer, schedulesCard, type AnswerEvent, type CardState, type RatingValue, type Scheduler } from "@shared/learning/fsrs"
import { earnsGems, isCompleteRun, runScore } from "@shared/learning/score"
import type { SessionUpload } from "@shared/learning/upload"
import type { PrismaClient } from "./client"

// Learning data: card states, sessions, answers and daily totals. saveSession() is the one place
// with SQLite-specific SQL (ON CONFLICT upserts, date()); a PostgreSQL build would write the same
// rows inside a transaction instead of a D1 batch.

export interface StoredCard extends CardState {
  itemKey: string
  exerciseId: string
}

type CardRow = Awaited<ReturnType<PrismaClient["cardState"]["findMany"]>>[number]

export function toState(row: CardRow): StoredCard {
  return {
    itemKey: row.itemKey,
    exerciseId: row.exerciseId,
    state: row.state as CardState["state"],
    due: row.due.getTime(),
    stability: row.stability,
    stabilityFast: row.stabilityFast,
    difficulty: row.difficulty,
    scheduledDays: row.scheduledDays,
    learningStep: row.learningStep,
    reps: row.reps,
    lapses: row.lapses,
    lastReview: row.lastReview?.getTime() ?? null,
    correctCount: row.correctCount,
    wrongCount: row.wrongCount,
    streak: row.streak,
    lastAnsweredAt: row.lastAnsweredAt.getTime(),
  }
}

/** Every card state of a user in one dataset. */
export async function loadCardStates(prisma: PrismaClient, userId: string, datasetId: string): Promise<StoredCard[]> {
  const rows = await prisma.cardState.findMany({ where: { userId, datasetId } })
  return rows.map(toState)
}

/** Every card state of a user, by dataset (the start page and statistics need them all at once). */
export async function loadAllCardStates(prisma: PrismaClient, userId: string, datasetIds: readonly string[]): Promise<Record<string, StoredCard[]>> {
  const out: Record<string, StoredCard[]> = Object.fromEntries(datasetIds.map((id) => [id, []]))
  for (const row of await prisma.cardState.findMany({ where: { userId } })) out[row.datasetId]?.push(toState(row))
  return out
}

const cardId = (itemKey: string, exerciseId: string) => `${itemKey}\u0000${exerciseId}`

/** D1 allows at most 100 bound parameters per statement. */
const MAX_PARAMS = 100

function chunks<T>(rows: readonly T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size))
  return out
}

/** Stored answers a card replays at most; far more than anyone gives one card by learning. */
export const MAX_REPLAY_ANSWERS = 2000
const storedAnswers = (card: CardState) => card.correctCount + card.wrongCount
const iso = (ms: number) => new Date(ms).toISOString()

/** The local date (YYYY-MM-DD) of a moment for a device `utcOffset` minutes east of UTC. */
export function localDate(ms: number, utcOffset: number): string {
  return new Date(ms + utcOffset * 60_000).toISOString().slice(0, 10)
}

/** A complete run that earned a better gem than the stored best had. */
export interface NewGem {
  packId: string
  exerciseId: string
  difficulty: string
  tier: GemTier
  percent: number
}

export type SaveResult = { status: "saved"; cards: StoredCard[]; gem: NewGem | null } | { status: "duplicate" } | { status: "conflict" }

export interface Best {
  exerciseId: string
  format: string
  difficulty: string
  scorePercent: number
  timeMs: number
  achievedAt: number
}

/** The personal bests of a user in one pack (whole pack only, no filtered parts yet). */
export async function loadBests(prisma: PrismaClient, userId: string, packId: string): Promise<Best[]> {
  const rows = await prisma.personalBest.findMany({ where: { userId, packId, filterHash: "" } })
  return rows.map((row) => ({
    exerciseId: row.exerciseId,
    format: row.format,
    difficulty: row.difficulty,
    scorePercent: row.scorePercent,
    timeMs: row.timeMs,
    achievedAt: row.achievedAt.getTime(),
  }))
}

interface NewAnswer extends AnswerEvent {
  id: string
}

/**
 * Stores a finished session: the session, its answers, the new card states and the daily totals,
 * in one D1 batch (atomic, one round trip). A repeated upload of the same session id changes
 * nothing. The card states are computed here from the answers, never taken from the client.
 *
 * Normally each answer is newer than the card's last one and simply applies on top. An answer
 * older than that (a phone that was offline while the laptop uploaded) replays the card's whole
 * history in time order. Two uploads for the same card at the same moment may lose one update of
 * card_state (the newer answer wins); review keeps every answer, so the cache can be rebuilt.
 *
 * A complete time trial (every item of the pack once, `packItems`, or `trialSize` of them) or survival run (see
 * isCompleteRun) also updates the personal best in the same batch, only if it beats the stored
 * one. A survival best holds its points in score_percent and earns no gem.
 */
export async function saveSession(
  db: D1Database,
  prisma: PrismaClient,
  sched: Scheduler,
  userId: string,
  datasetId: string,
  upload: SessionUpload,
  packItems: readonly string[],
  /** Items a time trial of this pack asks, if fewer than all (see trialCount). */
  trialSize?: number,
): Promise<SaveResult> {
  const existing = await prisma.studySession.findUnique({ where: { id: upload.id }, select: { userId: true } })
  if (existing) return existing.userId === userId ? { status: "duplicate" } : { status: "conflict" }

  const answers = upload.answers.map((answer, index) => ({
    ...answer,
    id: `${upload.id}:${index}`,
    rating: answer.rating as RatingValue,
    affectsSchedule: affectsSchedule(upload.mode, answer.correct),
  }))

  // New answers per card.
  const byCard = new Map<string, { itemKey: string; exerciseId: string; answers: NewAnswer[] }>()
  for (const answer of answers) {
    const id = cardId(answer.itemKey, answer.exerciseId)
    const entry = byCard.get(id) ?? { itemKey: answer.itemKey, exerciseId: answer.exerciseId, answers: [] }
    entry.answers.push(answer)
    byCard.set(id, entry)
  }

  // All states of the dataset at once: a few hundred rows at most, and a filter by card would
  // need more bound parameters than D1 allows.
  const current = new Map((await loadCardStates(prisma, userId, datasetId)).map((card) => [cardId(card.itemKey, card.exerciseId), card]))
  // A late answer (older than the card's last one) replays the card's whole history. That costs
  // one read and one FSRS step per stored answer, so a card with a longer history keeps its state
  // and only stores the late answers: the stored answers stay, and nothing an upload picks can make
  // one request read an unbounded history.
  const late = [...byCard.entries()].filter(([id, entry]) => {
    const before = current.get(id)
    return before && entry.answers.some((answer) => answer.answeredAt < before.lastAnsweredAt)
  })
  const tooLong = new Set(late.filter(([id]) => storedAnswers(current.get(id)!) > MAX_REPLAY_ANSWERS).map(([id]) => id))
  const replay = late.filter(([id]) => !tooLong.has(id))
  const replayIds = new Set(replay.map(([id]) => id))
  const history = new Map<string, NewAnswer[]>()
  // User, dataset, the exercise ids and Prisma's limit and offset take the other parameters.
  const replayExercises = [...new Set(replay.map(([, entry]) => entry.exerciseId))]
  for (const keys of chunks([...new Set(replay.map(([, entry]) => entry.itemKey))], Math.max(1, MAX_PARAMS - 4 - replayExercises.length))) {
    const rows = await prisma.review.findMany({
      where: { userId, datasetId, itemKey: { in: keys }, exerciseId: { in: replayExercises } },
      select: { id: true, itemKey: true, exerciseId: true, correct: true, rating: true, affectsSchedule: true, answeredAt: true },
    })
    for (const row of rows) {
      const id = cardId(row.itemKey, row.exerciseId)
      if (!replayIds.has(id)) continue
      const list = history.get(id) ?? []
      list.push({ id: row.id, correct: row.correct, rating: row.rating as RatingValue, affectsSchedule: row.affectsSchedule, answeredAt: row.answeredAt.getTime() })
      history.set(id, list)
    }
  }

  const byId = (a: NewAnswer, b: NewAnswer) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)
  const inOrder = (a: NewAnswer, b: NewAnswer) => a.answeredAt - b.answeredAt || byId(a, b)
  const cards: StoredCard[] = []
  for (const [id, entry] of byCard) {
    if (tooLong.has(id)) {
      // The card goes on from its stored state; a late answer is stored as one that did not move it.
      let state: CardState = current.get(id)!
      for (const answer of [...entry.answers].sort(inOrder)) {
        if (answer.answeredAt < state.lastAnsweredAt) {
          answer.affectsSchedule = false
          continue
        }
        answer.affectsSchedule = schedulesCard(state, answer)
        state = applyAnswer(sched, state, answer)
      }
      cards.push({ ...state, itemKey: entry.itemKey, exerciseId: entry.exerciseId })
      continue
    }
    // A replay starts from nothing and runs the stored history together with the new answers.
    const replaying = replayIds.has(id)
    let state: CardState | undefined = replaying ? undefined : current.get(id)
    for (const answer of [...(replaying ? (history.get(id) ?? []) : []), ...entry.answers].sort(inOrder)) {
      // A "when-due" answer is decided against the card as it stands and stored as decided, so a
      // later replay gives the same card. Stored answers are already decided.
      answer.affectsSchedule = schedulesCard(state, answer)
      state = applyAnswer(sched, state, answer)
    }
    if (state) cards.push({ ...state, itemKey: entry.itemKey, exerciseId: entry.exerciseId })
  }

  const statements: D1PreparedStatement[] = []
  const correctCount = answers.filter((answer) => answer.correct).length
  const exerciseIds = new Set(answers.map((answer) => answer.exerciseId))
  const complete = exerciseIds.size === 1 && isCompleteRun(upload.format, answers, packItems, trialSize)
  // The points of a survival run, else the percentage.
  const score = runScore(upload.format, answers, packItems, trialSize)
  const durationMs = upload.finishedAt - upload.startedAt
  statements.push(
    db
      .prepare(
        `INSERT INTO "study_session" ("id", "user_id", "pack_id", "dataset_id", "mode", "started_at", "finished_at", "locale", "content_version", "utc_offset", "item_count", "correct_count", "duration_ms", "created_at", "difficulty", "format", "score_percent", "complete")
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT ("id") DO NOTHING`,
      )
      .bind(
        upload.id,
        userId,
        upload.packId,
        datasetId,
        upload.mode,
        iso(upload.startedAt),
        iso(upload.finishedAt),
        upload.locale,
        upload.contentVersion,
        upload.utcOffset,
        new Set(answers.map((answer) => cardId(answer.itemKey, answer.exerciseId))).size,
        correctCount,
        durationMs,
        new Date().toISOString(),
        upload.difficulty ?? null,
        upload.format ?? null,
        score,
        complete ? 1 : 0,
      ),
  )

  const reviewColumns = 14
  for (const rows of chunks(answers, Math.floor(MAX_PARAMS / reviewColumns))) {
    statements.push(
      db
        .prepare(
          `INSERT INTO "review" ("id", "session_id", "user_id", "dataset_id", "item_key", "exercise_id", "module", "correct", "rating", "affects_schedule", "given_key", "duration_ms", "answered_at", "attempt")
           VALUES ${rows.map(() => `(${Array(reviewColumns).fill("?").join(", ")})`).join(", ")} ON CONFLICT ("id") DO NOTHING`,
        )
        .bind(
          ...rows.flatMap((a) => [
            a.id,
            upload.id,
            userId,
            datasetId,
            a.itemKey,
            a.exerciseId,
            a.module,
            a.correct ? 1 : 0,
            a.rating,
            a.affectsSchedule === true ? 1 : 0,
            a.givenKey,
            a.durationMs,
            iso(a.answeredAt),
            a.attempt ?? null,
          ]),
        ),
    )
  }

  // A state only replaces one that is not newer, so an older upload never undoes a newer one.
  const cardColumns = 18
  for (const rows of chunks(cards, Math.floor(MAX_PARAMS / cardColumns))) {
    statements.push(
      db
        .prepare(
          `INSERT INTO "card_state" ("user_id", "dataset_id", "item_key", "exercise_id", "state", "due", "stability", "stability_fast", "difficulty", "scheduled_days", "learning_step", "reps", "lapses", "last_review", "correct_count", "wrong_count", "streak", "last_answered_at")
           VALUES ${rows.map(() => `(${Array(cardColumns).fill("?").join(", ")})`).join(", ")}
           ON CONFLICT ("user_id", "dataset_id", "item_key", "exercise_id") DO UPDATE SET
             "state" = excluded."state", "due" = excluded."due", "stability" = excluded."stability",
             "stability_fast" = excluded."stability_fast", "difficulty" = excluded."difficulty",
             "scheduled_days" = excluded."scheduled_days", "learning_step" = excluded."learning_step",
             "reps" = excluded."reps", "lapses" = excluded."lapses", "last_review" = excluded."last_review",
             "correct_count" = excluded."correct_count", "wrong_count" = excluded."wrong_count",
             "streak" = excluded."streak", "last_answered_at" = excluded."last_answered_at"
           WHERE excluded."last_answered_at" >= "card_state"."last_answered_at"`,
        )
        .bind(
          ...rows.flatMap((c) => [
            userId,
            datasetId,
            c.itemKey,
            c.exerciseId,
            c.state,
            iso(c.due),
            c.stability,
            c.stabilityFast,
            c.difficulty,
            c.scheduledDays,
            c.learningStep,
            c.reps,
            c.lapses,
            c.lastReview === null ? null : iso(c.lastReview),
            c.correctCount,
            c.wrongCount,
            c.streak,
            iso(c.lastAnsweredAt),
          ]),
        ),
    )
  }

  // Daily totals of every day this session touched, recomputed from review (with each
  // session's own UTC offset), so repeating or reordering uploads never double counts. A card is
  // new on the day of its first review; reviews at the same moment are told apart by rowid, which
  // the (user, card, answered_at) index already orders, so the check stays one index step. The
  // client-chosen review id would make it scan every earlier review with that timestamp.
  const dates = [...new Set(answers.map((answer) => localDate(answer.answeredAt, upload.utcOffset)))]
  const from = iso(Math.min(...answers.map((a) => a.answeredAt)) - 2 * 86_400_000)
  const to = iso(Math.max(...answers.map((a) => a.answeredAt)) + 2 * 86_400_000)
  statements.push(
    db
      .prepare(
        `INSERT INTO "daily_stat" ("user_id", "date", "reviews", "correct", "new_cards", "duration_ms")
         SELECT r."user_id", date(r."answered_at", s."utc_offset" || ' minutes') AS "day", COUNT(*), SUM(r."correct"),
           SUM(CASE WHEN NOT EXISTS (
             SELECT 1 FROM "review" p WHERE p."user_id" = r."user_id" AND p."dataset_id" = r."dataset_id"
               AND p."item_key" = r."item_key" AND p."exercise_id" = r."exercise_id"
               AND (p."answered_at" < r."answered_at" OR (p."answered_at" = r."answered_at" AND p."rowid" < r."rowid"))
           ) THEN 1 ELSE 0 END),
           SUM(r."duration_ms")
         FROM "review" r JOIN "study_session" s ON s."id" = r."session_id"
         WHERE r."user_id" = ? AND r."answered_at" >= ? AND r."answered_at" < ?
           AND date(r."answered_at", s."utc_offset" || ' minutes') IN (${dates.map(() => "?").join(", ")})
         GROUP BY "day"
         ON CONFLICT ("user_id", "date") DO UPDATE SET "reviews" = excluded."reviews", "correct" = excluded."correct",
           "new_cards" = excluded."new_cards", "duration_ms" = excluded."duration_ms"`,
      )
      .bind(userId, from, to, ...dates),
  )

  let gem: NewGem | null = null
  if (complete && upload.format) {
    const exerciseId = [...exerciseIds][0]
    const difficulty = upload.difficulty ?? ""
    const before = await prisma.personalBest.findUnique({
      where: { userId_packId_exerciseId_format_difficulty_filterHash: { userId, packId: upload.packId, exerciseId, format: upload.format, difficulty, filterHash: "" } },
      select: { scorePercent: true },
    })
    const tier = earnsGems(upload.format) ? gemTier(score) : 0
    if (tier > gemTier(before?.scorePercent ?? 0)) gem = { packId: upload.packId, exerciseId, difficulty, tier, percent: Math.round(score) }
    statements.push(
      db
        .prepare(
          `INSERT INTO "personal_best" ("user_id", "pack_id", "exercise_id", "format", "difficulty", "filter_hash", "score_percent", "time_ms", "session_id", "achieved_at")
           VALUES (?, ?, ?, ?, ?, '', ?, ?, ?, ?)
           ON CONFLICT ("user_id", "pack_id", "exercise_id", "format", "difficulty", "filter_hash") DO UPDATE SET
             "score_percent" = excluded."score_percent", "time_ms" = excluded."time_ms",
             "session_id" = excluded."session_id", "achieved_at" = excluded."achieved_at"
           WHERE excluded."score_percent" > "personal_best"."score_percent"
             OR (excluded."score_percent" = "personal_best"."score_percent" AND excluded."time_ms" < "personal_best"."time_ms")`,
        )
        .bind(userId, upload.packId, [...exerciseIds][0], upload.format, upload.difficulty ?? "", score, durationMs, upload.id, iso(upload.finishedAt)),
    )
  }

  await db.batch(statements)
  return { status: "saved", cards, gem }
}
