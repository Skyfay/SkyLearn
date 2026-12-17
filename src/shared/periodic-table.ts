// The layout of the periodic table for "table-tap": 18 groups, seven periods, and the
// lanthanides and actinides in two rows of their own below (rows 9 and 10, row 8 stays empty).
// Group 3 of periods 6 and 7 holds a placeholder that points to those rows.
//
// Imported by the content build under plain Node, so keep imports relative with `.ts`.

export const PERIODIC_COLUMNS = 18
export const PERIODIC_ROWS = 10
export const ELEMENT_COUNT = 118

/** The tables a table-tap exercise can name. */
export const TABLES = ["periodic"] as const
export type TableId = (typeof TABLES)[number]

export interface TableCell {
  /** 1–7 for the periods, 9 and 10 for the lanthanides and actinides. */
  row: number
  /** 1–18, the group in rows 1–7. */
  column: number
  period: number
  /** The group, or null for the lanthanides and actinides. */
  group: number | null
}

/** The first atomic number of each period, and the one after the last. */
const PERIOD_STARTS = [1, 3, 11, 19, 37, 55, 87, 119]

/** Where an element sits, by its atomic number; null for anything that is not 1–118. */
export function periodicCell(number: number): TableCell | null {
  if (!Number.isInteger(number) || number < 1 || number > ELEMENT_COUNT) return null
  const period = PERIOD_STARTS.findIndex((start, i) => number >= start && number < PERIOD_STARTS[i + 1]) + 1
  const i = number - PERIOD_STARTS[period - 1]
  const at = (column: number) => ({ row: period, column, period, group: column })
  if (period === 1) return at(number === 1 ? 1 : 18)
  if (period <= 3) return at(i < 2 ? i + 1 : i + 11)
  if (period <= 5) return at(i + 1)
  if (i < 2) return at(i + 1)
  // Lanthanum to lutetium and actinium to lawrencium, under groups 3 to 17.
  if (i < 17) return { row: period + 3, column: i + 1, period, group: null }
  return at(i - 13)
}

/** The placeholders in group 3 that point to the rows below, with the range they stand for. */
export const PERIODIC_PLACEHOLDERS = [
  { row: 6, column: 3, from: 57, to: 71 },
  { row: 7, column: 3, from: 89, to: 103 },
] as const
