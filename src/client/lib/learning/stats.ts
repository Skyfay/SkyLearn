import { queryOptions, useQueries, useQuery } from "@tanstack/react-query"
import { gemTier, type GemTier } from "@shared/awards"
import { isDue, progressLevel, retrievability, type CardState, type ProgressLevel, type Scheduler } from "@shared/learning/fsrs"
import { cardId } from "@shared/learning/selection"
import { localDay } from "@shared/learning/streak"
import type { SessionUpload } from "@shared/learning/upload"
import { apiFetch } from "@/lib/api"
import { contentIndexQuery, datasetFileQuery, packFileQuery, type ContentIndexFile, type ContentPack, type DatasetFile } from "@/lib/content"
import { sessionQuery } from "@/lib/session"
import { guestSessions } from "./guest-sessions"
import { outboxEntries } from "./outbox"
import { progressQuery, useScheduler, withPending, type CardsByExercise } from "./progress"
import type { Best } from "./bests"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// What the overview and the statistics page show: per pack how well it is known and what is due
// (from the card states, so it works for guests and offline too), plus the learner's daily
// totals, gems and mix-ups from /api/stats.

export interface LearnerStats {
  days: { date: string; reviews: number; correct: number; newCards: number; durationMs: number }[]
  totals: { reviews: number; correct: number; durationMs: number; sessions: number }
  bests: (Best & { packId: string })[]
  confusions: { datasetId: string; itemKey: string; givenKey: string; count: number }[]
}

export function statsQuery(userId: string | undefined) {
  return queryOptions({
    queryKey: ["progress", "stats", userId ?? "guest"],
    queryFn: async (): Promise<LearnerStats | null> => {
      if (!userId) return null
      const { data, error } = await apiFetch<LearnerStats>("/api/stats")
      if (error) throw error
      return data
    },
    staleTime: 30_000,
  })
}

export function useLearnerStats(userId: string | undefined, enabled = true) {
  return useQuery({ ...statsQuery(userId), enabled })
}

export type LevelCounts = Record<ProgressLevel, number>

export interface WeakCard {
  itemKey: string
  exerciseId: string
  recall: number
  lapses: number
}

export interface PackSummary {
  pack: ContentPack
  keys: string[]
  /** Cards (items × exercises) per level. */
  levels: LevelCounts
  cards: number
  due: number
  /** Share of cards at least consolidated, 0–100. */
  percent: number
  exercises: {
    id: string
    due: number
    levels: LevelCounts
    /** Items at least consolidated. */
    known: Set<string>
    /** Items due now. */
    dueKeys: string[]
    /** Card states by item key, of the whole dataset (with the answers still waiting on the device). */
    cards: Map<string, CardState>
  }[]
  /** Cards already answered wrong at least once, weakest recall first. */
  weak: WeakCard[]
}

const emptyLevels = (): LevelCounts => ({ new: 0, learning: 0, consolidated: 0, mastered: 0 })

/** Known share of a level count: consolidated and mastered cards. */
export function knownPercent(levels: LevelCounts, total: number): number {
  return total ? Math.round(((levels.consolidated + levels.mastered) / total) * 100) : 0
}

export interface Summaries {
  ready: boolean
  index: ContentIndexFile | undefined
  packs: PackSummary[]
  datasets: Map<string, DatasetFile>
  userId: string | undefined
  /** The server's progress could not be loaded (offline); what the device knows is shown. */
  progressError: boolean
  /** The scheduler and the time the summaries were made, to read single cards the same way. */
  sched: Scheduler | null
  now: number
}

/** Summaries of every pack for the signed-in learner (or the guest's sessions on this device). */
export function usePackSummaries(): Summaries {
  const { data: session, isPending: sessionPending } = useQuery(sessionQuery)
  const userId = session?.user.id
  const index = useQuery(contentIndexQuery)
  const sched = useScheduler()
  const packs = index.data?.packs ?? []
  const datasetIds = [...new Set(packs.map((pack) => pack.dataset))]
  const packFiles = useQueries({ queries: packs.map((pack) => packFileQuery(pack.file)) })
  const progress = useQueries({ queries: datasetIds.map((id) => ({ ...progressQuery(id, userId), enabled: !sessionPending })) })
  const datasetFiles = useQueries({
    queries: datasetIds.map((id) => {
      const files = index.data!.datasets[id].files
      return datasetFileQuery(files[getLocale()] ?? files.en)
    }),
  })

  const datasets = new Map<string, DatasetFile>()
  datasetFiles.forEach((query, i) => query.data && datasets.set(datasetIds[i], query.data))
  const progressError = progress.some((query) => query.isError)
  const ready =
    !!index.data && !!sched && packFiles.every((query) => query.data) && progress.every((query) => query.data || query.isError)
  if (!ready || !sched) return { ready: false, index: index.data, packs: [], datasets, userId, progressError, sched: null, now: Date.now() }

  const packDataset = (id: string) => packs.find((pack) => pack.id === id)?.dataset
  const pending: SessionUpload[] = userId ? outboxEntries(userId).map((entry) => entry.upload) : guestSessions()
  const cardsByDataset = new Map<string, CardsByExercise>()
  datasetIds.forEach((id, i) => cardsByDataset.set(id, withPending(sched, progress[i].data?.cards ?? [], pending, packDataset, id)))

  const now = Date.now()
  const summaries = packs.map((pack, i): PackSummary => {
    const keys = packFiles[i].data!.items
    const byExercise = cardsByDataset.get(pack.dataset) ?? new Map()
    const levels = emptyLevels()
    const weak: WeakCard[] = []
    let due = 0
    const exercises = pack.exercises.map((exercise) => {
      const cards: Map<string, CardState> = byExercise.get(exercise.id) ?? new Map()
      const own = emptyLevels()
      const known = new Set<string>()
      const dueKeys: string[] = []
      for (const key of keys) {
        const card = cards.get(key)
        const level = progressLevel(sched, card, now)
        own[level]++
        if (level === "consolidated" || level === "mastered") known.add(key)
        if (isDue(card, now)) dueKeys.push(key)
        if (card && card.lapses + card.wrongCount > 0) weak.push({ itemKey: key, exerciseId: exercise.id, recall: retrievability(sched, card, now), lapses: card.lapses })
      }
      for (const level of Object.keys(own) as ProgressLevel[]) levels[level] += own[level]
      due += dueKeys.length
      return { id: exercise.id, due: dueKeys.length, levels: own, known, dueKeys, cards }
    })
    const cards = keys.length * pack.exercises.length
    weak.sort((a, b) => a.recall - b.recall || b.lapses - a.lapses)
    return { pack, keys, levels, cards, due, percent: knownPercent(levels, cards), exercises, weak }
  })
  return { ready: true, index: index.data, packs: summaries, datasets, userId, progressError, sched, now }
}

const LEVEL_ORDER: ProgressLevel[] = ["new", "learning", "consolidated", "mastered"]

export interface ItemProgress {
  /** The weakest level among the exercises already practised; new if none is. */
  level: ProgressLevel
  /** Lowest chance to recall it now among those exercises, 0–1; null if none is practised. */
  recall: number | null
  /** The earliest next review, epoch ms; null if none is practised. */
  due: number | null
}

/** How well each item of a pack is known, over all its exercises. */
export function itemProgress(pack: PackSummary, sched: Scheduler, now: number): Map<string, ItemProgress> {
  const out = new Map<string, ItemProgress>()
  for (const key of pack.keys) {
    let level: ProgressLevel | null = null
    let recall: number | null = null
    let due: number | null = null
    for (const exercise of pack.exercises) {
      const card = exercise.cards.get(key)
      if (!card || card.state === 0) continue
      const own = progressLevel(sched, card, now)
      if (level === null || LEVEL_ORDER.indexOf(own) < LEVEL_ORDER.indexOf(level)) level = own
      recall = Math.min(recall ?? 1, retrievability(sched, card, now))
      due = Math.min(due ?? Infinity, card.due)
    }
    out.set(key, { level: level ?? "new", recall, due })
  }
  return out
}

/**
 * Cards coming due on each of the next `days` days (index 0 is today, with everything overdue),
 * each card once even where packs overlap. `dayOf` turns a time into the learner's local date.
 */
export function dueForecast(packs: PackSummary[], dates: string[], dayOf: (ms: number) => string): number[] {
  const seen = new Set<string>()
  const counts = dates.map(() => 0)
  for (const pack of packs) {
    const keys = new Set(pack.keys)
    for (const exercise of pack.exercises)
      for (const [key, card] of exercise.cards) {
        if (card.state === 0 || !keys.has(key)) continue
        const id = cardId(pack.pack.dataset, exercise.id, key)
        if (seen.has(id)) continue
        seen.add(id)
        const day = dayOf(card.due)
        const index = day <= dates[0] ? 0 : dates.indexOf(day)
        if (index >= 0) counts[index]++
      }
  }
  return counts
}

/** Cards at least consolidated across packs, each card once. */
export function distinctKnown(packs: PackSummary[]): number {
  const ids = new Set<string>()
  for (const pack of packs) for (const exercise of pack.exercises) for (const key of exercise.known) ids.add(cardId(pack.pack.dataset, exercise.id, key))
  return ids.size
}

/** Due cards across packs, each card once even where packs overlap (Europe within the world). */
export function distinctDue(packs: PackSummary[]): number {
  const ids = new Set<string>()
  for (const pack of packs) for (const exercise of pack.exercises) for (const key of exercise.dueKeys) ids.add(cardId(pack.pack.dataset, exercise.id, key))
  return ids.size
}

/** The text of a dataset item's property in the loaded language, e.g. a country name. */
export function datasetText(datasets: Map<string, DatasetFile>, datasetId: string, itemKey: string, property = "name"): string {
  const item = datasets.get(datasetId)?.items.find((entry) => entry.key === itemKey)
  const value = item?.[property]
  return typeof value === "string" ? value : itemKey
}

/** The highest gem earned anywhere in a pack, 0 if none. */
export function packGem(bests: LearnerStats["bests"] | undefined, packId: string): GemTier {
  let tier: GemTier = 0
  for (const best of bests ?? []) if (best.packId === packId) tier = Math.max(tier, gemTier(best.scorePercent)) as GemTier
  return tier
}

/** Today in the device's time zone, as the daily totals count days. */
export function today(): string {
  return localDay(Date.now(), -new Date().getTimezoneOffset())
}

/** "2 h 05 min" or "12 min". */
export function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000)
  if (minutes < 60) return m.duration_minutes({ minutes })
  return m.duration_hours({ hours: Math.floor(minutes / 60), minutes: String(minutes % 60).padStart(2, "0") })
}
