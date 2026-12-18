import { survivalLives, type SessionFormat } from "../exercises/registry.ts"

// The percentage of a run and whether it counts for a personal best. Shared, so the summary the
// learner sees and the best the Worker stores are the same number.

/** Weight of an item found on the 1st, 2nd or 3rd try (map-tap); not found is 0. */
export const ATTEMPT_WEIGHTS = [1, 0.5, 0.25] as const

export interface ScoredAnswer {
  itemKey: string
  correct: boolean
  /** map-tap: the try that found the item (1–3), 0 if it was not found. */
  attempt?: number
  /** estimate: the points for how near it was, 0 to 1. */
  points?: number
}

/** How much one answer is worth, 0 to 1. */
export function answerWeight(answer: ScoredAnswer): number {
  if (answer.points !== undefined) return answer.points
  if (answer.attempt !== undefined) return answer.attempt >= 1 ? (ATTEMPT_WEIGHTS[answer.attempt - 1] ?? 0) : 0
  return answer.correct ? 1 : 0
}

/**
 * Percentage of a run, 0 to 100 with one decimal: the first answer of each item counts (a missed
 * item asked again later in a learn session does not earn its points back). `itemCount` is the
 * number of items the run should have asked; unanswered ones count 0.
 */
export function scorePercent(answers: readonly ScoredAnswer[], itemCount?: number): number {
  const first = new Map<string, ScoredAnswer>()
  for (const answer of answers) if (!first.has(answer.itemKey)) first.set(answer.itemKey, answer)
  const total = itemCount ?? first.size
  if (!total) return 0
  let sum = 0
  for (const answer of first.values()) sum += answerWeight(answer)
  return Math.round((sum / total) * 1000) / 10
}

/**
 * Whether a run counts for a best. A time trial must ask every item of the pack exactly once. A
 * survival run asks each item at most once and ends when its lives are gone or every item was asked.
 */
export function isCompleteRun(format: SessionFormat | undefined, answers: readonly ScoredAnswer[], items: readonly string[]): boolean {
  const asked = new Set(answers.map((answer) => answer.itemKey))
  if (asked.size !== answers.length || !answers.length) return false
  const lives = survivalLives(format)
  if (lives !== null) {
    const lost = answers.filter((answer) => !answer.correct).length
    return lost === lives || (lost < lives && asked.size === items.length && items.every((key) => asked.has(key)))
  }
  if (format !== "time-trial" || answers.length !== items.length) return false
  return items.every((key) => asked.has(key))
}

/** Points of a survival run: the sum of its answers' weights, with one decimal. */
export function survivalScore(answers: readonly ScoredAnswer[]): number {
  return Math.round(answers.reduce((sum, answer) => sum + answerWeight(answer), 0) * 10) / 10
}

/**
 * The score a run stores: the points of a survival run, else its percentage (of every item of the
 * pack in a time trial).
 */
export function runScore(format: SessionFormat | undefined, answers: readonly ScoredAnswer[], items: readonly string[]): number {
  if (survivalLives(format) !== null) return survivalScore(answers)
  return scorePercent(answers, format === "time-trial" ? items.length : undefined)
}

/** Whether a best of this format earns gems (only time trials; survival counts points). */
export function earnsGems(format: string): boolean {
  return format === "time-trial"
}

/** Whether a run beats a best: a higher percentage, or the same one in less time. */
export function beats(run: { scorePercent: number; timeMs: number }, best: { scorePercent: number; timeMs: number } | null | undefined): boolean {
  if (!best) return true
  return run.scorePercent > best.scorePercent || (run.scorePercent === best.scorePercent && run.timeMs < best.timeMs)
}
