import { z } from "zod"
import { DIFFICULTIES, EXERCISE_MODULE_TYPES, QUESTION_TIME_LIMIT_MS, SESSION_FORMATS, SURVIVAL_MODULES, survivalLives, type ExerciseModuleType } from "../exercises/registry.ts"
import { MAP_ATTEMPTS, SESSION_MODES, isRatingAllowed } from "./rating.ts"

// The body of POST /api/sessions: one finished session with all its answers. The client sends it
// once per session (again after a failed attempt); the Worker validates it here, then against the
// content index, and stores it idempotently (the session id comes from the client).

export const UPLOAD_LIMITS = {
  answers: 500,
  /** One answer may take at most ten minutes. */
  answerMs: 10 * 60_000,
  /** A session lasts at most six hours. */
  sessionMs: 6 * 3_600_000,
  /** Sessions wait in the outbox for at most 60 days (offline, signed out). */
  maxAgeMs: 60 * 86_400_000,
  /** Tolerated clock difference between device and server. */
  clockSkewMs: 5 * 60_000,
  /** How far an answer may pass the time limit of a survival question (rendering, slow devices). */
  answerSlackMs: 2_000,
} as const

const key = z.string().regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/).max(64)
const time = z.number().int().nonnegative()

export const answerSchema = z.strictObject({
  itemKey: key,
  exerciseId: key,
  module: z.enum(EXERCISE_MODULE_TYPES as [ExerciseModuleType, ...ExerciseModuleType[]]),
  correct: z.boolean(),
  rating: z.number().int().min(1).max(4),
  /** The item the learner picked or typed, if it is one (confusion statistics). */
  givenKey: key.nullable(),
  durationMs: z.number().int().min(0).max(UPLOAD_LIMITS.answerMs),
  answeredAt: time,
  /** map-tap and table-tap only: the try that found the item (1–3), 0 if it was not found. Correct means found on the first try. */
  attempt: z.number().int().min(0).max(MAP_ATTEMPTS).optional(),
  /** estimate only: the points for how near the number was (0 to 1). Correct means 1, within the tolerance. */
  points: z.number().min(0).max(1).optional(),
})
export type UploadAnswer = z.output<typeof answerSchema>

export const sessionUploadSchema = z.strictObject({
  id: z.uuid(),
  packId: key,
  mode: z.enum(SESSION_MODES),
  startedAt: time,
  finishedAt: time,
  locale: z.string().regex(/^[a-z]{2}(?:-[A-Z]{2})?$/),
  contentVersion: z.number().int().positive(),
  /** Minutes east of UTC on the device (Europe/Zurich in winter: 60), for the daily statistics. */
  utcOffset: z.number().int().min(-14 * 60).max(14 * 60),
  difficulty: z.enum(DIFFICULTIES).optional(),
  format: z.enum(SESSION_FORMATS).optional(),
  answers: z.array(answerSchema).min(1).max(UPLOAD_LIMITS.answers),
})
export type SessionUpload = z.output<typeof sessionUploadSchema>

/** What the Worker knows about the content (bundled at build time, see content-index.ts). */
export interface ContentIndex {
  datasets: Record<string, { version: number; items: readonly string[] }>
  packs: Record<string, { dataset: string; items: readonly string[]; trialSize?: number; exercises: readonly { id: string; modules: readonly string[] }[] }>
}

/** Checks an upload against the content and the clock; returns the first problem or null. */
export function checkUpload(upload: SessionUpload, index: ContentIndex, now: number): string | null {
  const pack = index.packs[upload.packId]
  if (!pack) return "unknown_pack"
  const dataset = index.datasets[pack.dataset]
  if (!dataset) return "unknown_dataset"
  if (upload.contentVersion > dataset.version) return "unknown_content_version"

  const { startedAt, finishedAt } = upload
  if (finishedAt < startedAt || finishedAt - startedAt > UPLOAD_LIMITS.sessionMs) return "bad_duration"
  if (finishedAt > now + UPLOAD_LIMITS.clockSkewMs) return "in_future"
  if (startedAt < now - UPLOAD_LIMITS.maxAgeMs) return "too_old"
  // A time trial or survival run asks every item once at most, without the schedule deciding.
  if (upload.format && upload.mode !== "practice") return "bad_format"
  const survival = survivalLives(upload.format) !== null

  const items = new Set(pack.items)
  const datasetItems = new Set(dataset.items)
  const exercises = new Map(pack.exercises.map((exercise) => [exercise.id, exercise.modules]))
  let answerTime = 0
  for (const answer of upload.answers) {
    const modules = exercises.get(answer.exerciseId)
    if (!modules) return "unknown_exercise"
    if (!modules.includes(answer.module)) return "unknown_module"
    if (!items.has(answer.itemKey)) return "unknown_item"
    if (answer.givenKey !== null && !datasetItems.has(answer.givenKey)) return "unknown_item"
    if (answer.answeredAt < startedAt || answer.answeredAt > finishedAt) return "answer_outside_session"
    if (!isRatingAllowed(answer.module, answer.correct, answer.rating, upload.difficulty)) return "bad_rating"
    if (answer.module === "map-tap" || answer.module === "table-tap") {
      if (answer.attempt === undefined || answer.correct !== (answer.attempt === 1)) return "bad_attempt"
    } else if (answer.attempt !== undefined) return "bad_attempt"
    if (answer.module === "estimate") {
      if (answer.points === undefined || answer.correct !== (answer.points === 1)) return "bad_points"
    } else if (answer.points !== undefined) return "bad_points"
    if (survival) {
      // One question at a time, each within its time limit (a little slack for the device).
      const limit = QUESTION_TIME_LIMIT_MS[answer.module]
      if (!SURVIVAL_MODULES.includes(answer.module) || limit === undefined) return "bad_format"
      if (answer.durationMs > limit + UPLOAD_LIMITS.answerSlackMs) return "bad_duration"
    }
    answerTime += answer.durationMs
  }
  // Answers cannot take longer together than the session itself (a little slack for rounding).
  if (answerTime > finishedAt - startedAt + UPLOAD_LIMITS.clockSkewMs) return "bad_duration"
  return null
}
