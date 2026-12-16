import type { ExerciseModuleType } from "../exercises/registry.ts"
import type { RatingValue } from "./fsrs.ts"

// How an answer becomes an FSRS rating (1 Again, 2 Hard, 3 Good, 4 Easy). The client rates, the
// Worker checks that the rating fits the module and the answer (isRatingAllowed).

export type SessionMode = "learn" | "practice"
export const SESSION_MODES = ["learn", "practice"] as const satisfies readonly SessionMode[]

/** Thresholds per module, in milliseconds. */
export const RATING_THRESHOLDS = {
  "multiple-choice": { slowMs: 8_000 },
  match: { slowMs: 8_000 },
  "type-in": { slowMs: 8_000, fastMs: 2_000 },
} as const

export interface RatedAnswer {
  correct: boolean
  durationMs: number
  /** type-in: accepted with a typo. */
  typo?: boolean
}

export function rateAnswer(module: ExerciseModuleType, answer: RatedAnswer, flashcardRating?: RatingValue): RatingValue {
  if (!answer.correct) return 1
  switch (module) {
    case "flashcard":
      return flashcardRating && flashcardRating > 1 ? flashcardRating : 3
    case "multiple-choice":
    case "match":
      // Never Easy: guessing among four options hits a quarter of the time.
      return answer.durationMs > RATING_THRESHOLDS[module].slowMs ? 2 : 3
    case "type-in": {
      const t = RATING_THRESHOLDS["type-in"]
      if (answer.typo || answer.durationMs > t.slowMs) return 2
      return answer.durationMs < t.fastMs ? 4 : 3
    }
    case "map-tap":
      return answer.durationMs < 2_000 ? 4 : 3
  }
}

/** Whether a rating is possible for an answer in this module. */
export function isRatingAllowed(module: ExerciseModuleType, correct: boolean, rating: number): boolean {
  if (!correct) return rating === 1
  if (module === "multiple-choice" || module === "match") return rating === 2 || rating === 3
  return rating >= 2 && rating <= 4
}

/**
 * Practice runs through every item; a right answer there counts but leaves the schedule alone,
 * so a test does not push everything back. Mistakes always count.
 */
export function affectsSchedule(mode: SessionMode, correct: boolean): boolean {
  return mode === "learn" || !correct
}
