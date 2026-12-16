// Learning streaks from the days with at least one answer (daily_stat, the learner's local dates).

const DAY_MS = 86_400_000

/** Days since 1970-01-01 of a YYYY-MM-DD date. */
function dayNumber(date: string): number {
  return Math.round(Date.parse(`${date}T00:00:00Z`) / DAY_MS)
}

/** YYYY-MM-DD of `ms` on a device `utcOffset` minutes east of UTC. */
export function localDay(ms: number, utcOffset: number): string {
  return new Date(ms + utcOffset * 60_000).toISOString().slice(0, 10)
}

/** The date `days` days before a YYYY-MM-DD date. */
export function daysBefore(date: string, days: number): string {
  return new Date((dayNumber(date) - days) * DAY_MS).toISOString().slice(0, 10)
}

export interface Streak {
  /** Days in a row up to today; a streak that ended yesterday still counts until today ends. */
  current: number
  /** The longest run ever. */
  record: number
  /** Whether today already has an answer. */
  today: boolean
}

export function streak(activeDates: readonly string[], today: string): Streak {
  const days = [...new Set(activeDates.map(dayNumber))].sort((a, b) => a - b)
  let record = 0
  let run = 0
  let previous = Number.NaN
  for (const day of days) {
    run = day === previous + 1 ? run + 1 : 1
    record = Math.max(record, run)
    previous = day
  }
  const now = dayNumber(today)
  const last = days.at(-1)
  const current = last === now || last === now - 1 ? run : 0
  return { current, record, today: last === now }
}
