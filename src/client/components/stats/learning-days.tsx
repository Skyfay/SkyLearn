import { daysBefore, type Streak } from "@shared/learning/streak"
import type { LearnerStats } from "@/lib/learning/stats"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// "Lerntage": the last 12 weeks as a heatmap, one column per week (Monday on top), coloured by
// the answers of the day. Today is outlined; days still ahead in this week stay empty.

const WEEKS = 12
const SHADE = ["bg-secondary", "bg-primary/35", "bg-primary/55", "bg-primary/80", "bg-primary"]

/** 0 for no answers, else 1–4 relative to the busiest day shown. */
function shade(count: number, max: number): number {
  if (!count) return 0
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)))
}

export function LearningDays({ days, day, run }: { days: LearnerStats["days"] | null; day: string; run: Streak | null }) {
  const reviews = new Map((days ?? []).map((d) => [d.date, d.reviews]))
  const weekday = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7
  const first = daysBefore(day, weekday + 7 * (WEEKS - 1))
  const cells = Array.from({ length: WEEKS * 7 }, (_, i) => {
    const date = daysBefore(first, -i)
    return { date, count: reviews.get(date) ?? 0, future: date > day }
  })
  const max = Math.max(1, ...cells.map((cell) => cell.count))
  const dayFormat = new Intl.DateTimeFormat(getLocale(), { weekday: "short", day: "numeric", month: "short" })
  // 2024-01-01 was a Monday.
  const weekdayName = (i: number) => new Intl.DateTimeFormat(getLocale(), { weekday: "short" }).format(new Date(Date.UTC(2024, 0, 1 + i, 12)))
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card px-5 py-[18px] shadow-card" data-testid="learning-days">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{m.stats_days()}</h2>
        {run && (
          <span className="text-xs text-muted-foreground" data-testid="streak-line">
            {m.stats_streak_line({ current: run.current, record: run.record })}
          </span>
        )}
      </div>
      <div className="flex gap-2">
        <div aria-hidden="true" className="grid grid-rows-[repeat(7,16px)] gap-1 font-mono text-[10px] leading-4 text-muted-foreground-2">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i}>{i % 2 === 0 ? weekdayName(i) : ""}</span>
          ))}
        </div>
        <div role="img" aria-label={m.stats_days_label()} className="grid grid-flow-col auto-cols-[16px] grid-rows-[repeat(7,16px)] gap-1" data-testid="activity">
          {cells.map((cell) => (
            <span
              key={cell.date}
              title={cell.future ? undefined : m.stats_day({ date: dayFormat.format(new Date(`${cell.date}T12:00:00`)), count: cell.count })}
              data-date={cell.date}
              data-count={cell.count}
              className={cn(
                "rounded-[4px]",
                cell.future ? "invisible" : SHADE[shade(cell.count, max)],
                cell.date === day && "outline-2 outline-offset-1 outline-foreground",
              )}
            />
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="flex items-center gap-1.5 text-[11px] text-muted-foreground-2">
        {m.stats_less()}
        {SHADE.filter((_, i) => i !== 1 && i !== 3).map((tone) => (
          <span key={tone} className={cn("size-2.5 rounded-[3px]", tone)} />
        ))}
        {m.stats_more()}
      </div>
    </section>
  )
}
