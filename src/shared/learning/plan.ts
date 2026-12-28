import { CHOICE_COUNT, type ExerciseModuleType } from "../exercises/registry.ts"
import { CONSOLIDATED_MIN_STABILITY_DAYS, isDue, type CardState } from "./fsrs.ts"
import type { SessionMode } from "./rating.ts"

// Session planning: which items a session asks, in which order, with which module, and the
// choices of a multiple-choice task. Pure functions with an injectable random source, so the
// tests can pin them down.

export type Random = () => number

/** A small seeded generator (mulberry32) for reproducible sessions in tests. */
export function seededRandom(seed: number): Random {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function shuffle<T>(items: readonly T[], random: Random): T[] {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export const NEW_CARDS_PER_SESSION = 10
/** What the learner can pick for the new cards of a learn session. */
export const NEW_CARD_CHOICES = [10, 20, "all"] as const
export type NewCardChoice = (typeof NEW_CARD_CHOICES)[number]

export function isNewCardChoice(value: unknown): value is NewCardChoice {
  return (NEW_CARD_CHOICES as readonly unknown[]).includes(value)
}

export function newCardLimit(choice: NewCardChoice | undefined): number {
  return choice === "all" ? Infinity : (choice ?? NEW_CARDS_PER_SESSION)
}
export const MAX_REVIEWS_PER_SESSION = 100

export interface PlanInput {
  mode: SessionMode
  /** Item keys of the pack, in pack order. */
  items: readonly string[]
  /** Card states of this exercise by item key. */
  cards: ReadonlyMap<string, CardState>
  now: number
  random: Random
  newLimit?: number
  reviewLimit?: number
}

/**
 * learn: due cards (oldest first) mixed with up to `newLimit` new ones (ten by default), spread evenly.
 * practice: every item of the pack once, shuffled.
 */
export function planSession(input: PlanInput): string[] {
  const { items, cards, now, random } = input
  if (input.mode === "practice") return shuffle(items, random)

  const due = items
    .filter((key) => isDue(cards.get(key), now))
    .sort((a, b) => cards.get(a)!.due - cards.get(b)!.due)
    .slice(0, input.reviewLimit ?? MAX_REVIEWS_PER_SESSION)
  const fresh = shuffle(
    items.filter((key) => (cards.get(key)?.state ?? 0) === 0),
    random,
  ).slice(0, input.newLimit ?? NEW_CARDS_PER_SESSION)
  return interleave(due, fresh)
}

/** Spreads `b` evenly through `a`, starting with an item of `a` when there is one. */
export function interleave<T>(a: readonly T[], b: readonly T[]): T[] {
  if (!a.length) return [...b]
  if (!b.length) return [...a]
  const out: T[] = []
  let bi = 0
  for (let ai = 0; ai < a.length; ai++) {
    out.push(a[ai])
    // b[bi] goes after ceil((bi + 1) * a.length / (b.length + 1)) items of a.
    while (bi < b.length && Math.ceil(((bi + 1) * a.length) / (b.length + 1)) <= ai + 1) out.push(b[bi++])
  }
  while (bi < b.length) out.push(b[bi++])
  return out
}

/** Which way the learner answers: one module for the whole session, or chosen per card. */
export type AnswerPreference = "auto" | ExerciseModuleType

/** "auto": right answers in a row after which a card is typed instead of picked from four. */
export const TYPE_AFTER_STREAK = 3

/**
 * "auto" moves a card from recognising to recalling: multiple choice until it was right
 * TYPE_AFTER_STREAK times in a row, then typing (with suggestions, and without once the card is
 * consolidated, see typeInHelp). A mistake ends the row, so the card goes back to multiple choice.
 * Items with a number to estimate (`estimable`) are always estimated when the exercise can, unless
 * the learner chose another module; "estimate" falls back to the other modules for items without
 * one.
 */
export function moduleFor(available: readonly ExerciseModuleType[], preference: AnswerPreference, card: CardState | undefined, estimable = false): ExerciseModuleType {
  const canEstimate = estimable && available.includes("estimate")
  if (preference === "estimate" || preference === "auto") {
    if (canEstimate) return "estimate"
  } else if (available.includes(preference)) return preference
  available = available.filter((module) => module !== "estimate")
  if (card && card.state !== 0 && card.streak >= TYPE_AFTER_STREAK && available.includes("type-in")) return "type-in"
  if (available.includes("multiple-choice")) return "multiple-choice"
  return available.find((module) => module !== "match") ?? available[0]
}

/** Typing help: suggestions from the pack while typing, or none once the card is consolidated. */
export type TypeInHelp = "suggest" | "free"

export function typeInHelp(card: CardState | undefined): TypeInHelp {
  return card && card.state === 2 && card.stability >= CONSOLIDATED_MIN_STABILITY_DAYS ? "free" : "suggest"
}

export const MATCH_PAIRS = 6
export { CHOICE_COUNT }

/** Choices of a multiple-choice task that come from the item itself ("#wrong1"), not from another item. */
export const OWN_CHOICE_PREFIX = "#"

/**
 * The options of a multiple-choice task whose wrong answers are properties of the item itself
 * (quiz questions): the item key for the right answer and "#<property>" for each wrong one, shuffled.
 */
export function ownChoices(key: string, distractors: readonly string[], random: Random): string[] {
  return shuffle([key, ...distractors.slice(0, CHOICE_COUNT - 1).map((property) => OWN_CHOICE_PREFIX + property)], random)
}

/**
 * The options of a multiple-choice task: the answer plus distractors, look-alikes first
 * (similar.json), then others from the pack, shuffled.
 */
export function pickChoices(
  answer: string,
  pool: readonly string[],
  similar: readonly (readonly string[])[],
  random: Random,
  count = CHOICE_COUNT,
  /** The answer text of an item: options that read the same as one already picked are left out (moons share a planet). */
  textOf?: (key: string) => string,
): string[] {
  const lookAlikes = shuffle(
    [...new Set(similar.filter((group) => group.includes(answer)).flat())].filter((key) => key !== answer && pool.includes(key)),
    random,
  )
  const rest = shuffle(
    pool.filter((key) => key !== answer && !lookAlikes.includes(key)),
    random,
  )
  // At most two look-alikes, so the task stays fair while they still turn up regularly.
  const texts = new Set(textOf ? [textOf(answer)] : [])
  const distractors: string[] = []
  for (const key of [...lookAlikes.slice(0, 2), ...rest]) {
    if (distractors.length >= count - 1) break
    if (textOf) {
      const text = textOf(key)
      if (texts.has(text)) continue
      texts.add(text)
    }
    distractors.push(key)
  }
  return shuffle([answer, ...distractors], random)
}

/** Items on one "order" board unless the pack sets a size. */
export const ORDER_SIZE = 5

/** Keys sorted by their value, smallest first (ties by key, so the order is stable). */
export function expectedOrder(keys: readonly string[], valueOf: (key: string) => number): string[] {
  return [...keys].sort((a, b) => valueOf(a) - valueOf(b) || a.localeCompare(b))
}

/**
 * Whether each item of an "order" board sits in its place: the value at its position is the one
 * the sorted order has there (so two items with the same value may swap).
 */
export function checkOrder(placed: readonly string[], valueOf: (key: string) => number): Map<string, boolean> {
  const sorted = expectedOrder(placed, valueOf)
  return new Map(placed.map((key, index) => [key, valueOf(key) === valueOf(sorted[index])]))
}

/** The board in a shuffled order that is not already sorted (for two or more distinct values). */
export function shuffleUnsorted(keys: readonly string[], valueOf: (key: string) => number, random: Random): string[] {
  let out = shuffle(keys, random)
  for (let i = 0; i < 10 && [...checkOrder(out, valueOf).values()].every(Boolean); i++) out = shuffle(keys, random)
  return out
}

/** Items asked again after a wrong answer come back after this many other tasks. */
export const REQUEUE_GAP = 3
/** How often one item may come back within a session. */
export const MAX_REPEATS = 3

/** The remaining queue with `key` put back REQUEUE_GAP places later (or at the end). */
export function requeue(remaining: readonly string[], key: string): string[] {
  const at = Math.min(remaining.length, REQUEUE_GAP)
  return [...remaining.slice(0, at), key, ...remaining.slice(at)]
}
