import type { ContentIndex, SessionUpload } from "@shared/learning/upload"
import { trialCount } from "@shared/learning/score"

// Sample progress for the test account of a pull request preview (flag.ts): two weeks of short
// learn sessions in a few packs and one time trial, stored through saveSession() like real
// uploads, so the start page, statistics, due cards and gems have something to show.

const DAY = 86_400_000
/** Packs to fill, in this order; ones the content no longer has are skipped. */
const SAMPLE_PACKS = ["greek-major-gods", "planets-order", "flags-europe", "capitals-europe", "elements-first-20"]
const ITEMS_PER_SESSION = 8
const ANSWER_MS = 5_000

export interface SampleSession {
  datasetId: string
  items: readonly string[]
  trialSize?: number
  upload: SessionUpload
}

/** A deterministic 0..1 value per string, so every preview gets the same progress. */
function noise(seed: string): number {
  let hash = 2166136261
  for (let i = 0; i < seed.length; i++) hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619)
  return (hash >>> 0) / 2 ** 32
}

/** The uploads to store, oldest first (saveSession expects every card's answers in order). */
export function sampleSessions(index: ContentIndex, now: number): SampleSession[] {
  const packs = SAMPLE_PACKS.flatMap((id) => {
    const pack = index.packs[id]
    const dataset = pack && index.datasets[pack.dataset]
    const exercise = pack?.exercises.find((candidate) => candidate.modules.includes("multiple-choice"))
    return pack && dataset && exercise && pack.items.length >= 4 ? [{ id, pack, version: dataset.version, exerciseId: exercise.id }] : []
  })
  if (!packs.length) return []

  const sessions: SampleSession[] = []
  let count = 0
  const add = (entry: (typeof packs)[number], start: number, keys: readonly string[], options: { correctRate: number; format?: "time-trial" }) => {
    const answers = keys.map((itemKey, i) => {
      const correct = noise(`${entry.id}:${itemKey}:${start}`) < options.correctRate
      const other = entry.pack.items.find((key) => key !== itemKey)!
      return {
        itemKey,
        exerciseId: entry.exerciseId,
        module: "multiple-choice" as const,
        correct,
        rating: correct ? 3 : 1,
        givenKey: correct ? itemKey : other,
        durationMs: ANSWER_MS - 1_000,
        answeredAt: start + (i + 1) * ANSWER_MS,
      }
    })
    count++
    sessions.push({
      datasetId: entry.pack.dataset,
      items: entry.pack.items,
      trialSize: entry.pack.trialSize,
      upload: {
        id: `00000000-0000-4000-8000-${String(count).padStart(12, "0")}`,
        packId: entry.id,
        mode: options.format ? "practice" : "learn",
        startedAt: start,
        finishedAt: start + (keys.length + 1) * ANSWER_MS,
        locale: "en",
        contentVersion: entry.version,
        utcOffset: 60,
        ...(options.format ? { format: options.format } : {}),
        answers,
      },
    })
  }

  // Learn sessions on most of the last 14 days, one pack per day in turn; each pack moves on
  // through its items, so earlier cards come back for review.
  const offsets = new Map<string, number>()
  for (let daysAgo = 14; daysAgo >= 1; daysAgo--) {
    if (daysAgo % 5 === 0) continue
    const entry = packs[daysAgo % packs.length]
    const offset = offsets.get(entry.id) ?? 0
    const keys = Array.from({ length: Math.min(ITEMS_PER_SESSION, entry.pack.items.length) }, (_, i) => entry.pack.items[(offset + i) % entry.pack.items.length])
    offsets.set(entry.id, offset + ITEMS_PER_SESSION / 2)
    add(entry, now - daysAgo * DAY - 3 * 3_600_000, keys, { correctRate: 0.8 })
  }
  // A time trial yesterday evening: a complete run earns a gem.
  const first = packs[0]
  add(first, now - DAY + 2 * 3_600_000, first.pack.items.slice(0, trialCount(first.pack.items, first.pack.trialSize)), {
    correctRate: 0.92,
    format: "time-trial",
  })
  return sessions
}
