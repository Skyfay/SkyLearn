import { createContext, use, type ReactNode } from "react"
import { localDay } from "@shared/learning/streak"
import type { ContentExercise } from "@/lib/content"
import { usePackSummaries, type PackSummary, type Summaries } from "@/lib/learning/stats"
import type { CardState } from "@shared/learning/fsrs"
import { cardId } from "@shared/learning/selection"
import type { SessionUpload } from "@shared/learning/upload"
import { history } from "./history"
import { useStore } from "./store"

const Context = createContext<Summaries | null>(null)

/** Works out how well every pack is known, once for all screens and again after a session. */
export function SummariesProvider({ children }: { children: ReactNode }) {
  // Not read here, but the summaries come from it.
  useStore(history)
  return <Context value={usePackSummaries()}>{children}</Context>
}

export function useSummaries(): Summaries {
  const summaries = use(Context)
  if (!summaries) throw new Error("useSummaries needs a SummariesProvider")
  return summaries
}

const PLAYABLE = new Set(["multiple-choice", "map-tap", "table-tap"])

/** Whether the app can ask the exercise. Typing, pairs and putting in order are still missing. */
export const isPlayable = (exercise: ContentExercise) => exercise.modules.some(({ type }) => PLAYABLE.has(type))

/** One session of a round: the cards it knows about decide what it asks. */
export interface Run {
  packId: string
  exerciseId: string
  mode: "learn" | "practice"
  cards: Map<string, CardState>
  newLimit: number
}

export interface Today {
  /** Due cards, each one once even where packs overlap. */
  due: number
  topics: number
  runs: Run[]
  /** Nothing is due, so the round brings new cards. */
  fresh: boolean
}

const NEW_CARDS = 10

/** What "Learn today" asks: the due cards of every started pack, or else new ones of the latest. */
export function today(packs: PackSummary[], sessions: SessionUpload[]): Today {
  const latest = [...new Set(sessions.map(({ packId }) => packId).reverse())]
  const started = latest.map((id) => packs.find(({ pack }) => pack.id === id)).filter((pack) => pack !== undefined)
  const seen = new Set<string>()
  const runs: Run[] = []
  for (const { pack, exercises } of started) {
    for (const exercise of exercises) {
      const own = pack.exercises.find(({ id }) => id === exercise.id)
      if (!own || !isPlayable(own)) continue
      const keys = exercise.dueKeys.filter((key) => !seen.has(cardId(pack.dataset, exercise.id, key)))
      if (!keys.length) continue
      for (const key of keys) seen.add(cardId(pack.dataset, exercise.id, key))
      runs.push({ packId: pack.id, exerciseId: exercise.id, mode: "learn", cards: new Map(keys.map((key) => [key, exercise.cards.get(key)!])), newLimit: 0 })
    }
  }
  if (runs.length) return { due: seen.size, topics: new Set(runs.map(({ packId }) => packId)).size, runs, fresh: false }
  for (const { pack, exercises } of started) {
    const exercise = exercises.find(({ id, levels }) => levels.new > 0 && pack.exercises.some((own) => own.id === id && isPlayable(own)))
    if (exercise) return { due: 0, topics: 0, fresh: true, runs: [{ packId: pack.id, exerciseId: exercise.id, mode: "learn", cards: exercise.cards, newLimit: NEW_CARDS }] }
  }
  return { due: 0, topics: 0, runs: [], fresh: false }
}

/** The run of a single exercise, as its page starts it. */
export function runOf(summary: PackSummary, exerciseId: string, mode: Run["mode"]): Run | null {
  const exercise = summary.exercises.find(({ id }) => id === exerciseId)
  return exercise ? { packId: summary.pack.id, exerciseId, mode, cards: exercise.cards, newLimit: NEW_CARDS } : null
}

const SECONDS_PER_CARD = 8
export const minutesFor = (cards: number) => Math.max(1, Math.ceil((cards * SECONDS_PER_CARD) / 60))

/** The local dates with at least one answer. */
export const activeDays = (sessions: SessionUpload[]) => [...new Set(sessions.flatMap(({ answers, utcOffset }) => answers.map(({ answeredAt }) => localDay(answeredAt, utcOffset))))]
