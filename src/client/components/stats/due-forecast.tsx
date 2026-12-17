import { Link } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// "Was als Nächstes fällig wird": cards coming due on each of the next 7 days (today includes
// everything overdue) and a button into "Learn today" for what is due right now.

export function DueForecast({ dates, counts, dueNow }: { dates: string[]; counts: number[] | null; dueNow: number | null }) {
  const max = Math.max(1, ...(counts ?? []))
  const weekday = new Intl.DateTimeFormat(getLocale(), { weekday: "short" })
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card px-5 py-[18px] shadow-card" data-testid="forecast">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{m.stats_forecast()}</h2>
        <span className="text-xs text-muted-foreground">{m.stats_forecast_days()}</span>
      </div>
      <div role="img" aria-label={m.stats_forecast_label()} className="flex h-[110px] items-end gap-2">
        {dates.map((date, i) => {
          const count = counts?.[i] ?? 0
          return (
            <span key={date} className="flex h-full flex-1 flex-col items-center justify-end gap-1" data-testid={`forecast-${i}`} data-count={count}>
              <span className={cn("font-mono text-[11px]", i === 0 ? "text-foreground" : "text-muted-foreground")}>{counts ? count : "–"}</span>
              <span className={cn("min-h-[3px] w-full rounded-[4px]", i === 0 ? "bg-primary" : count ? "bg-primary/30" : "bg-secondary")} style={{ height: `${(count / max) * 100}%` }} />
              <span className={cn("text-[11px]", i === 0 ? "text-foreground" : "text-muted-foreground")}>
                {i === 0 ? m.stats_today() : weekday.format(new Date(`${date}T12:00:00`))}
              </span>
            </span>
          )
        })}
      </div>
      {dueNow ? (
        <Button nativeButton={false} render={<Link to="/learn" />} className="h-10 rounded-[10px] font-semibold" data-testid="review-now">
          {m.stats_review_now({ count: dueNow })}
        </Button>
      ) : (
        <p className="flex h-10 items-center justify-center rounded-[10px] bg-secondary text-[13px] text-muted-foreground">{m.stats_nothing_due()}</p>
      )}
    </section>
  )
}
