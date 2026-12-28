// Checking typed answers. The learner should know the name, not its spelling: case, accents,
// punctuation and extra spaces never matter, spellings that sound the same count ("Afrodite" for
// "Aphrodite"), and longer answers may have small typos. The feedback then shows the right spelling.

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

/**
 * A normalized answer as it sounds, roughly and for German and English alike: two spellings of a
 * name that are read the same give the same text. Only for comparing, never shown.
 */
export function soundOf(normalized: string): string {
  return normalized
    .replace(/([ptrkg])h/g, (_, letter: string) => (letter === "p" ? "f" : letter))
    .replace(/([aou])e/g, "$1") // ä, ö and ü written out
    .replace(/([aeiou])h(?![aeiou])/g, "$1")
    .replace(/[yj]/g, "i")
    .replace(/ei/g, "ai")
    .replace(/t?z|ts|c(?=[ei])/g, "z")
    .replace(/ck|q|c(?!h)/g, "k")
    .replace(/x/g, "ks")
    .replace(/v/g, "w")
    .replace(/(\p{L})\1+/gu, "$1")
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
export const TWO_TYPOS_MIN_LENGTH = 8

/** Shorter answers count only as written: "Ko" is not "Co". */
const SOUND_MIN_LENGTH = 4

/** How many typos a normalized answer tolerates; a number none. */
export function allowedTypos(answer: string): number {
  if (/^[\d ]+$/.test(answer)) return 0
  const { length } = answer
  return length >= TWO_TYPOS_MIN_LENGTH ? 2 : length >= TYPO_MIN_LENGTH ? 1 : 0
}

export interface TypedCandidate {
  key: string
  /** Accepted spellings: the name and its aliases. */
  texts: readonly string[]
}

export interface TypedResult {
  correct: boolean
  /** Right, but not spelled that way. */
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
  const accepted = expected.texts.map(normalizeAnswer)
  // Items that share the answer (moons of one planet) do not compete with it.
  const rivals = others.filter((c) => c.key !== expected.key).flatMap((c) => c.texts.map(normalizeAnswer).filter((text) => !accepted.includes(text)))
  const sound = soundOf(given)
  // Typos away from a text: 0 when it sounds the same, Infinity beyond `max`.
  const distanceTo = (text: string, max: number) => {
    const sounds = text.length >= SOUND_MIN_LENGTH
    if (sounds && soundOf(text) === sound) return 0
    if (!max) return Infinity
    const d = Math.min(editDistance(given, text, max), sounds ? editDistance(sound, soundOf(text), max) : Infinity)
    return d <= max ? d : Infinity
  }
  const distance = Math.min(...accepted.map((text) => distanceTo(text, allowedTypos(text))))
  // Just as close to another item of the pack is ambiguous and does not count.
  const wrong = distance === Infinity || rivals.some((text) => distanceTo(text, distance) <= distance)
  return wrong ? { correct: false, typo: false, matchedKey: null } : { correct: true, typo: true, matchedKey: expected.key }
}
