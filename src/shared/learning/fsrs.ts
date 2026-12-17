import { DefaultScheduler, Rating, type Grade } from "ts-fsrs"

// Spaced repetition with FSRS (ts-fsrs, model FSRS-7). The client and the Worker run the same
// code with the same settings: the client to plan a session and show the next interval, the
// Worker to compute the card state it stores. Fuzz stays off, so both get the same intervals.
//
// Times are epoch milliseconds throughout, so states travel as plain JSON.

export type Scheduler = DefaultScheduler<"FSRS-7">
type FsrsCard = ReturnType<Scheduler["newCard"]>

/** 1 Again, 2 Hard, 3 Good, 4 Easy. */
export type RatingValue = 1 | 2 | 3 | 4

/** 0 new, 1 learning, 2 review, 3 relearning (as ts-fsrs counts them). */
export type CardStateValue = 0 | 1 | 2 | 3

export const SCHEDULER_OPTIONS = {
  desiredRetention: 0.9,
  enableFuzz: false,
  enableShortTerm: true,
} as const

let scheduler: Promise<Scheduler> | undefined

/** The scheduler, created once (ts-fsrs loads its model preset asynchronously). */
export function loadScheduler(): Promise<Scheduler> {
  scheduler ??= DefaultScheduler({ version: "FSRS-7", ...SCHEDULER_OPTIONS })
  return scheduler
}

/** What the app keeps per user × item × exercise: the FSRS memory state plus answer counts. */
export interface CardState {
  state: CardStateValue
  due: number
  stability: number
  stabilityFast: number
  difficulty: number
  scheduledDays: number
  learningStep: number
  reps: number
  lapses: number
  /** Last answer that changed the schedule. */
  lastReview: number | null
  correctCount: number
  wrongCount: number
  /** Correct answers in a row. */
  streak: number
  /** Last answer of any kind; uploads never overwrite a state with an older one. */
  lastAnsweredAt: number
}

/**
 * Whether an answer moves the card's schedule: always, never (right practice answers stored
 * before practice counted), or "when-due" (a right answer in practice, see schedulesCard).
 */
export type ScheduleEffect = boolean | "when-due"

/** One answer as it feeds the scheduler. */
export interface AnswerEvent {
  correct: boolean
  rating: RatingValue
  affectsSchedule: ScheduleEffect
  answeredAt: number
}

/**
 * Whether an answer changes the schedule of the card as it stands. A "when-due" answer counts for
 * a new card and for one that is due; on a card that is not due yet it only counts as an answer,
 * so running through a pack again and again does not push its cards to long intervals.
 */
export function schedulesCard(previous: CardState | undefined, answer: Pick<AnswerEvent, "affectsSchedule" | "answeredAt">): boolean {
  if (answer.affectsSchedule !== "when-due") return answer.affectsSchedule
  return !previous || previous.state === 0 || previous.due <= answer.answeredAt
}

// ts-fsrs keeps relearning cards in its "learning" schedule status.
const STATUS = ["new", "learning", "review", "learning"] as const

function toFsrsCard(sched: Scheduler, state: CardState | undefined, now: number): FsrsCard {
  const fresh = sched.newCard({ now: new Date(now) })
  if (!state || state.state === 0) return fresh
  return {
    ...fresh,
    stability: state.stability,
    stabilityFast: state.stabilityFast,
    difficulty: state.difficulty,
    state: state.state,
    scheduleStatus: STATUS[state.state],
    dueAt: new Date(state.due),
    lastReviewAt: state.lastReview === null ? null : new Date(state.lastReview),
    reps: state.reps,
    lapses: state.lapses,
    scheduledDays: state.scheduledDays,
    learningStep: state.learningStep,
  } as FsrsCard
}

function emptyState(now: number): CardState {
  return {
    state: 0,
    due: now,
    stability: 0,
    stabilityFast: 0,
    difficulty: 0,
    scheduledDays: 0,
    learningStep: 0,
    reps: 0,
    lapses: 0,
    lastReview: null,
    correctCount: 0,
    wrongCount: 0,
    streak: 0,
    lastAnsweredAt: now,
  }
}

/** The card after one more answer. Answers must come in time order (see replayCard). */
export function applyAnswer(sched: Scheduler, previous: CardState | undefined, answer: AnswerEvent): CardState {
  const base = previous ?? emptyState(answer.answeredAt)
  const next: CardState = {
    ...base,
    correctCount: base.correctCount + (answer.correct ? 1 : 0),
    wrongCount: base.wrongCount + (answer.correct ? 0 : 1),
    streak: answer.correct ? base.streak + 1 : 0,
    lastAnsweredAt: Math.max(previous?.lastAnsweredAt ?? 0, answer.answeredAt),
  }
  if (!schedulesCard(previous, answer)) return next

  // Never review "before" the last review: clocks of two devices may disagree a little.
  const now = Math.max(answer.answeredAt, base.lastReview ?? 0)
  const { card } = sched.review({ card: toFsrsCard(sched, previous, now), grade: answer.rating as Grade, now: new Date(now) })
  return {
    ...next,
    state: card.state as CardStateValue,
    due: new Date(card.dueAt).getTime(),
    stability: card.stability,
    stabilityFast: card.stabilityFast,
    difficulty: card.difficulty,
    scheduledDays: card.scheduledDays,
    learningStep: card.learningStep,
    reps: card.reps,
    lapses: card.lapses,
    lastReview: now,
  }
}

/** Rebuilds a card from its whole answer history, in time order. */
export function replayCard<T extends AnswerEvent>(sched: Scheduler, answers: readonly T[], tieBreak?: (a: T, b: T) => number): CardState | undefined {
  const sorted = [...answers].sort((a, b) => a.answeredAt - b.answeredAt || (tieBreak ? tieBreak(a, b) : 0))
  let state: CardState | undefined
  for (const answer of sorted) state = applyAnswer(sched, state, answer)
  return state
}

/** Probability (0 to 1) of remembering the card now; 0 for a new card. */
export function retrievability(sched: Scheduler, state: CardState | undefined, now: number): number {
  if (!state || state.state === 0 || state.lastReview === null) return 0
  const card = toFsrsCard(sched, state, now)
  const elapsed = Math.max(0, sched.chrono.difference(new Date(state.lastReview), new Date(now)))
  return sched.model.forgettingCurve(card, elapsed)
}

export function isDue(state: CardState | undefined, now: number): boolean {
  return !!state && state.state !== 0 && state.due <= now
}

/** Progress level shown in the app: new grey, learning orange, consolidated yellow, mastered green. */
export type ProgressLevel = "new" | "learning" | "consolidated" | "mastered"

/** A card in review from this stability (days) on is consolidated. */
export const CONSOLIDATED_MIN_STABILITY_DAYS = 7

export function progressLevel(sched: Scheduler, state: CardState | undefined, now: number): ProgressLevel {
  if (!state || state.state === 0) return "new"
  if (state.state === 1 || state.state === 3 || state.stability < CONSOLIDATED_MIN_STABILITY_DAYS) return "learning"
  if (state.stability > 30 && retrievability(sched, state, now) > 0.9) return "mastered"
  return "consolidated"
}

export { Rating }
