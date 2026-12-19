// Checking typed answers. Case, accents, punctuation and extra spaces never matter; small typos
// are allowed in longer answers (one from five characters, two from ten) and make the answer
// "Hard". Also the suggestions shown while typing.

/** Lower case, without accents, punctuation or extra spaces ("Côte d’Ivoire" → "cote d ivoire"). */
export function normalizeAnswer(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
}

/** Optimal string alignment distance (Levenshtein plus swapped neighbours), capped at max + 1. */
export function editDistance(a: string, b: string, max = 2): number {
  if (Math.abs(a.length - b.length) > max) return max + 1
  const rows: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) rows[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    let best = Infinity
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      let d = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d = Math.min(d, rows[i - 2][j - 2] + 1)
      rows[i][j] = d
      best = Math.min(best, d)
    }
    if (best > max) return max + 1
  }
  return rows[a.length][b.length]
}

/** Answers at least this long (after normalizing) may have one typo, and two from TWO_TYPOS_MIN_LENGTH. */
export const TYPO_MIN_LENGTH = 5
export const TWO_TYPOS_MIN_LENGTH = 10

/** How many typos an answer of this normalized length tolerates. */
export function allowedTypos(length: number): number {
  return length >= TWO_TYPOS_MIN_LENGTH ? 2 : length >= TYPO_MIN_LENGTH ? 1 : 0
}

export interface TypedCandidate {
  key: string
  /** Accepted spellings: the name and its aliases. */
  texts: readonly string[]
}

export interface TypedResult {
  correct: boolean
  typo: boolean
  /** The item the input names, if any (also a wrong one, for the confusion statistics). */
  matchedKey: string | null
}

/**
 * Checks input against the expected item. An exact match with another item makes the answer
 * wrong even if it is one typo away from the expected one ("Slovakia" for "Slovenia"). With
 * `exact`, only an exact match counts (Roman numerals: "MCMXCVI" is no typo of "MCMXCIV").
 */
export function checkTypedAnswer(input: string, expected: TypedCandidate, others: readonly TypedCandidate[], exact = false): TypedResult {
  const given = normalizeAnswer(input)
  if (!given) return { correct: false, typo: false, matchedKey: null }
  const same = (c: TypedCandidate) => c.texts.some((text) => normalizeAnswer(text) === given)
  if (same(expected)) return { correct: true, typo: false, matchedKey: expected.key }
  const other = others.find((c) => c.key !== expected.key && same(c))
  if (other) return { correct: false, typo: false, matchedKey: other.key }
  if (exact) return { correct: false, typo: false, matchedKey: null }
  // The closest accepted spelling, within the typos its length allows.
  let distance = Infinity
  for (const text of expected.texts) {
    const target = normalizeAnswer(text)
    const allowed = allowedTypos(target.length)
    const d = allowed ? editDistance(given, target, allowed) : Infinity
    if (d <= allowed) distance = Math.min(distance, d)
  }
  if (distance === Infinity) return { correct: false, typo: false, matchedKey: null }
  // A typo just as close to another item of the pack is ambiguous and does not count.
  const ambiguous = others.some((c) => c.key !== expected.key && c.texts.some((text) => editDistance(given, normalizeAnswer(text), distance) <= distance))
  return ambiguous ? { correct: false, typo: false, matchedKey: null } : { correct: true, typo: true, matchedKey: expected.key }
}

export interface Suggestion {
  key: string
  /** The spelling that matched: the name, or an alias when only that fits. */
  text: string
}

export const MAX_SUGGESTIONS = 6

/**
 * The items of the pack that fit what was typed so far, for the type-in suggestions: names that
 * start with it first, then names with a word that starts with it, then (from three characters)
 * names that contain it; each group alphabetical. Every item appears once.
 */
export function suggestAnswers(input: string, candidates: readonly TypedCandidate[], locale?: string, limit = MAX_SUGGESTIONS): Suggestion[] {
  const given = normalizeAnswer(input)
  if (!given) return []
  const found: (Suggestion & { rank: number })[] = []
  for (const candidate of candidates) {
    let best: (Suggestion & { rank: number }) | null = null
    for (const text of candidate.texts) {
      const target = normalizeAnswer(text)
      const rank = target.startsWith(given) ? 0 : target.split(" ").some((word) => word.startsWith(given)) ? 1 : given.length >= 3 && target.includes(given) ? 2 : -1
      if (rank >= 0 && (!best || rank < best.rank)) best = { key: candidate.key, text, rank }
    }
    if (best) found.push(best)
  }
  const collator = new Intl.Collator(locale)
  // Items with the same answer (moons of one planet) are suggested once.
  const seen = new Set<string>()
  return found
    .sort((a, b) => a.rank - b.rank || collator.compare(a.text, b.text))
    .filter((suggestion) => {
      const text = normalizeAnswer(suggestion.text)
      if (seen.has(text)) return false
      seen.add(text)
      return true
    })
    .slice(0, limit)
    .map(({ key, text }) => ({ key, text }))
}
