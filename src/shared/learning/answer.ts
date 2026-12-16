// Checking typed answers. Case, accents, punctuation and extra spaces never matter; on the
// "normal" difficulty one typo is allowed in longer answers and makes the answer "Hard".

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

/** Answers at least this long (after normalizing) may have one typo. */
export const TYPO_MIN_LENGTH = 6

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
 * wrong even if it is one typo away from the expected one ("Slovakia" for "Slovenia").
 */
export function checkTypedAnswer(input: string, expected: TypedCandidate, others: readonly TypedCandidate[]): TypedResult {
  const given = normalizeAnswer(input)
  if (!given) return { correct: false, typo: false, matchedKey: null }
  const exact = (c: TypedCandidate) => c.texts.some((text) => normalizeAnswer(text) === given)
  if (exact(expected)) return { correct: true, typo: false, matchedKey: expected.key }
  const other = others.find((c) => c.key !== expected.key && exact(c))
  if (other) return { correct: false, typo: false, matchedKey: other.key }
  const close = expected.texts.some((text) => {
    const target = normalizeAnswer(text)
    return target.length >= TYPO_MIN_LENGTH && editDistance(given, target, 1) <= 1
  })
  return close ? { correct: true, typo: true, matchedKey: expected.key } : { correct: false, typo: false, matchedKey: null }
}
