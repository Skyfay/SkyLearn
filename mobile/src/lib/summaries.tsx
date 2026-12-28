import { createContext, use, type ReactNode } from "react"
import { localDay } from "@shared/learning/streak"
import type { ContentExercise } from "@/lib/content"
import { dueGroups } from "@/lib/learning/round"
import { usePackSummaries, type PackSummary, type Summaries } from "@/lib/learning/stats"
import type { CardState } from "@shared/learning/fsrs"
import { newCardLimit } from "@shared/learning/plan"
import { planRound } from "@shared/learning/round"
import type { SessionUpload } from "@shared/learning/upload"
import { history } from "./history"
import { settings } from "./settings"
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

const PLAYABLE = new Set(["multiple-choice", "type-in", "map-tap", "table-tap"])

/** The ways to answer an exercise that the app has. Pairs, putting in order and estimating are still missing. */
export const playableModules = (exercise: ContentExercise) => exercise.modules.filter(({ type }) => PLAYABLE.has(type))
export const isPlayable = (exercise: ContentExercise) => playableModules(exercise).length > 0

/** One session of a round: the cards it knows about decide what it asks. */
export interface Run {
  packId: string
  exerciseId: string
  mode: "learn" | "practice"
  cards: Map<string, CardState>
  /** Asks only these: the part of the exercise in a "Learn now" round. */
  dueKeys?: string[]
  newLimit: number
}

export interface Today {
  /** Due cards, each one once even where packs overlap. */
  due: number
  topics: number
  /** The next round, empty when nothing is due. */
  runs: Run[]
}

/** What "Learn now" asks: a round of the due cards of every started pack, see planRound(). */
export function today(packs: PackSummary[], sessions: SessionUpload[]): Today {
  const latest = [...new Set(sessions.map(({ packId }) => packId).reverse())]
  const started = latest.flatMap((id) => {
    const summary = packs.find(({ pack }) => pack.id === id)
    if (!summary) return []
    const playable = new Set(summary.pack.exercises.filter(isPlayable).map((exercise) => exercise.id))
    return [{ ...summary, exercises: summary.exercises.filter((exercise) => playable.has(exercise.id)) }]
  })
  const now = Date.now()
  const groups = dueGroups(started, now).filter(({ cards }) => cards.length > 0)
  return {
    due: groups.reduce((sum, { cards }) => sum + cards.length, 0),
    topics: new Set(groups.map(({ pack }) => pack.id)).size,
    runs: planRound(groups).map(({ group, keys }) => ({ packId: group.pack.id, exerciseId: group.exercise.id, mode: "learn", cards: group.exercise.cards, dueKeys: keys, newLimit: 0 })),
  }
}

/** The run of a single exercise, as its page starts it. */
export function runOf(summary: PackSummary, exerciseId: string, mode: Run["mode"]): Run | null {
  const exercise = summary.exercises.find(({ id }) => id === exerciseId)
  return exercise ? { packId: summary.pack.id, exerciseId, mode, cards: exercise.cards, newLimit: newCardLimit(settings.get().newCards) } : null
}

const SECONDS_PER_CARD = 8
export const minutesFor = (cards: number) => Math.max(1, Math.ceil((cards * SECONDS_PER_CARD) / 60))

/** The local dates with at least one answer. */
export const activeDays = (sessions: SessionUpload[]) => [...new Set(sessions.flatMap(({ answers, utcOffset }) => answers.map(({ answeredAt }) => localDay(answeredAt, utcOffset))))]
