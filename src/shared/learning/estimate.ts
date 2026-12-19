// Estimate questions: the learner types a number and earns points by how near it is. Within the
// tolerance the answer is right (1 point); from there the points fall in a straight line to 0 at
// three times the tolerance. Shared, so the summary and the stored best agree.

/** How far past the tolerance an estimate still earns points, in tolerances. */
export const ESTIMATE_FALLOFF = 2

/** Points of an estimate, 0 to 1 in steps of 0.01. */
export function estimatePoints(guess: number, value: number, tolerance: number): number {
  if (!Number.isFinite(guess)) return 0
  const off = Math.abs(guess - value)
  if (off <= tolerance) return 1
  const points = 1 - (off - tolerance) / (tolerance * ESTIMATE_FALLOFF)
  // The small epsilon keeps float noise (0.4999…) from costing a point.
  return points <= 0 ? 0 : Math.floor(points * 100 + 1e-9) / 100
}

/**
 * A typed number in the learner's language: "1914", "3,5" or "3.5", "384 400", "384'400",
 * "384.400" (German) or "384,400" (English). A separator followed by exactly three digits is read
 * as a thousands separator in the language that uses it that way, otherwise as the decimal point.
 * Returns NaN for anything else.
 */
export function parseEstimate(input: string, locale: string): number {
  let text = input.trim().replace(/[\s\u00a0\u202f'\u2019]/g, "").replace(/^\u2212/, "-")
  if (!/^-?[\d.,]+$/.test(text) || !/\d/.test(text)) return NaN
  const comma = text.includes(",")
  const dot = text.includes(".")
  const thousands = locale.startsWith("de") ? "." : ","
  if (comma && dot) {
    // Both: the last one is the decimal point.
    const decimal = text.lastIndexOf(",") > text.lastIndexOf(".") ? "," : "."
    text = text.replaceAll(decimal === "," ? "." : ",", "").replace(decimal, ".")
  } else if (comma || dot) {
    const sep = comma ? "," : "."
    const parts = text.split(sep)
    const grouped = parts.length > 1 && parts.slice(1).every((part) => part.length === 3) && parts[0].replace("-", "").length > 0
    if (grouped && (sep === thousands || parts.length > 2)) text = parts.join("")
    else if (parts.length === 2) text = parts.join(".")
    else return NaN
  }
  const value = Number(text)
  return Number.isFinite(value) ? value : NaN
}
