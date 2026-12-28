import type { Difficulty, ExerciseModuleType } from "../exercises/registry.ts"
import type { RatingValue, ScheduleEffect } from "./fsrs.ts"

// How an answer becomes an FSRS rating (1 Again, 2 Hard, 3 Good, 4 Easy). The client rates, the
// Worker checks that the rating fits the module and the answer (isRatingAllowed).

export type SessionMode = "learn" | "practice"
export const SESSION_MODES = ["learn", "practice"] as const satisfies readonly SessionMode[]

/** Thresholds per module, in milliseconds. */
export const RATING_THRESHOLDS = {
  "multiple-choice": { slowMs: 8_000 },
  match: { slowMs: 8_000 },
  /** Per item: the time of a board divided by its items. */
  order: { slowMs: 8_000 },
  "type-in": { slowMs: 8_000, fastMs: 2_000 },
  /** Reading a question and typing a number takes longer. */
  estimate: { slowMs: 15_000 },
  "map-tap": { fastMs: 2_000 },
  "table-tap": { fastMs: 2_000 },
} as const

/** map-tap and table-tap: tries per item; the item is shown after the last miss. */
export const MAP_ATTEMPTS = 3

export interface RatedAnswer {
  correct: boolean
  durationMs: number
  /** type-in: accepted with a typo. */
  typo?: boolean
  /**
   * type-in: suggestions were shown, so recognising the answer was enough; never Easy.
   * multiple-choice: the learner should have typed and asked for the choices; always Hard.
   */
  assisted?: boolean
  /** Easy sessions take answers away and make later tasks simpler, so they never rate Easy (4). */
  difficulty?: Difficulty
}

export function rateAnswer(module: ExerciseModuleType, answer: RatedAnswer, flashcardRating?: RatingValue): RatingValue {
  const rating = rateRaw(module, answer, flashcardRating)
  return answer.difficulty === "easy" && rating === 4 ? 3 : rating
}

function rateRaw(module: ExerciseModuleType, answer: RatedAnswer, flashcardRating?: RatingValue): RatingValue {
  if (!answer.correct) return 1
  switch (module) {
    case "flashcard":
      return flashcardRating && flashcardRating > 1 ? flashcardRating : 3
    case "multiple-choice":
    case "match":
    case "order":
      // Never Easy: guessing among four options hits a quarter of the time.
      return answer.durationMs > RATING_THRESHOLDS[module].slowMs || (module === "multiple-choice" && answer.assisted) ? 2 : 3
    case "estimate":
      // Right means within the tolerance; never Easy, an estimate is not a recall.
      return answer.durationMs > RATING_THRESHOLDS.estimate.slowMs ? 2 : 3
    case "type-in": {
      const t = RATING_THRESHOLDS["type-in"]
      if (answer.typo || answer.durationMs > t.slowMs) return 2
      return answer.durationMs < t.fastMs && !answer.assisted ? 4 : 3
    }
    case "map-tap":
    case "table-tap":
      // Only a hit on the first try counts as correct (see answer.attempt); the time runs from the
      // end of the last zoom, so tiny countries are not always slow.
      return answer.durationMs < RATING_THRESHOLDS[module].fastMs ? 4 : 3
  }
}

/** Whether a rating is possible for an answer in this module. */
export function isRatingAllowed(module: ExerciseModuleType, correct: boolean, rating: number, difficulty?: Difficulty): boolean {
  if (!correct) return rating === 1
  if (module === "multiple-choice" || module === "match" || module === "order" || module === "estimate") return rating === 2 || rating === 3
  if (module === "map-tap" || module === "table-tap") return rating === 3 || (rating === 4 && difficulty !== "easy")
  return rating >= 2 && rating <= (difficulty === "easy" ? 3 : 4)
}

/**
 * Learn sessions and mistakes always move the schedule. Practice (and the time trial) runs through
 * every item: a right answer there takes a new card into learning and counts as the review of a
 * due one, but leaves a card that is not due alone (schedulesCard), so repeated runs do not
 * inflate its stability.
 */
export function affectsSchedule(mode: SessionMode, correct: boolean): ScheduleEffect {
  return mode === "learn" || !correct ? true : "when-due"
}
