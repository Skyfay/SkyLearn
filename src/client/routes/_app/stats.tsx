import { createFileRoute, Link } from "@tanstack/react-router"
import { daysBefore, localDay, streak } from "@shared/learning/streak"
import { Button } from "@/components/ui/button"
import { collectionIds, collectionTitle } from "@/components/learn/labels"
import { DueForecast } from "@/components/stats/due-forecast"
import { Knowledge } from "@/components/stats/knowledge"
import { LearningDays } from "@/components/stats/learning-days"
import { Showcase } from "@/components/stats/showcase"
import { distinctDue, distinctKnown, dueForecast, today, useLearnerStats, usePackSummaries } from "@/lib/learning/stats"
import { useLearnToday } from "@/lib/learning/selection"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// Statistics (design canvas "Statistik 7 · Kombination"): summary pills, the learning days of the
// last 12 weeks, what comes due in the next 7 days, what the learner knows per topic (map, flag
// grid or name chips) and the gem showcase. Only the topics the learner learns appear: started
// ones and those in "Learn today"; the others are one link.
export const Route = createFileRoute("/_app/stats")({
  staticData: { title: m.page_statistics_title },
  component: StatsPage,
})

const FORECAST_DAYS = 7

function StatsPage() {
  const summaries = usePackSummaries()
  const learnToday = useLearnToday()
  const { userId } = summaries
  const stats = useLearnerStats(userId, !!userId)
  const data = stats.data ?? null
  const day = today()
  const run = data ? streak(data.days.filter((d) => d.reviews > 0).map((d) => d.date), day) : null
  const recent = data?.days.filter((d) => d.date >= daysBefore(day, 29)) ?? []
  const recentReviews = recent.reduce((sum, d) => sum + d.reviews, 0)
  const recentCorrect = recent.reduce((sum, d) => sum + d.correct, 0)
  const weekNew = data?.days.filter((d) => d.date >= daysBefore(day, 6)).reduce((sum, d) => sum + d.newCards, 0) ?? null

  const ready = summaries.ready && learnToday.ready
  const mine = ready ? summaries.packs.filter((pack) => learnToday.started(pack.pack.id) || learnToday.has(pack.pack.id)) : []
  const others = ready ? summaries.packs.filter((pack) => !mine.includes(pack)) : []
  const otherCollections = collectionIds(others.map((pack) => pack.pack))
  const dates = Array.from({ length: FORECAST_DAYS }, (_, i) => daysBefore(day, -i))
  const offset = -new Date().getTimezoneOffset()
  const number = new Intl.NumberFormat(getLocale())

  const pills = [
    { id: "known", value: ready ? number.format(distinctKnown(mine)) : "–", label: m.stats_known_pill() },
    { id: "week", value: weekNew === null ? "–" : `+${number.format(weekNew)}`, label: m.stats_week_pill() },
    { id: "accuracy", value: recentReviews ? `${Math.round((recentCorrect / recentReviews) * 100)} %` : "–", label: m.stats_accuracy_pill(), title: m.stats_accuracy() },
    { id: "streak", value: run ? m.dashboard_days({ count: run.current }) : "–", label: m.stats_streak_pill() },
  ]

  return (
    <div className="flex flex-col gap-5 md:gap-7">
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{m.page_statistics_title()}</h1>
          <p className="text-sm text-muted-foreground">{m.stats_lead()}</p>
        </div>
        <dl className="flex flex-wrap gap-2">
          {pills.map((pill) => (
            <div key={pill.id} className="inline-flex flex-row-reverse items-baseline gap-1.5 rounded-[10px] border bg-card px-3 py-2" title={pill.title}>
              <dt className="text-xs text-muted-foreground">{pill.label}</dt>
              <dd className="text-[17px] font-semibold" data-testid={`stat-${pill.id}`}>
                {pill.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
      {!userId && <p className="text-[13px] text-muted-foreground">{m.stats_signin()}</p>}
      {stats.isError && <p className="text-[13px] text-warning">{m.stats_error()}</p>}
      {summaries.progressError && <p className="text-[13px] text-warning">{m.progress_error()}</p>}

      <div className="grid items-stretch gap-4 md:grid-cols-2">
        <LearningDays days={data?.days ?? null} day={day} run={run} />
        <DueForecast
          dates={dates}
          counts={ready ? dueForecast(mine, dates, (ms) => localDay(ms, offset)) : null}
          dueNow={ready ? distinctDue(summaries.packs.filter((pack) => learnToday.has(pack.pack.id))) : null}
        />
      </div>

      {!ready && (
        <p className="text-sm text-muted-foreground" role="status">
          {m.session_loading()}
        </p>
      )}
      {ready && mine.length > 0 && summaries.sched && (
        <Knowledge
          packs={mine}
          others={others.length}
          othersLink={otherCollections.length === 1 ? { collectionId: otherCollections[0] } : null}
          datasets={summaries.datasets}
          confusions={data?.confusions ?? []}
          sched={summaries.sched}
          now={summaries.now}
        />
      )}
      {ready && mine.length === 0 && (
        <section className="relative flex flex-col items-start gap-3 overflow-hidden rounded-2xl border bg-card p-6 shadow-card" data-testid="stats-empty">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[16px_16px]" />
          <strong className="relative text-[15px] font-semibold">{m.stats_none_title()}</strong>
          <p className="relative max-w-[520px] text-sm text-muted-foreground">{m.stats_none_text()}</p>
          <div className="relative flex flex-wrap gap-2">
            {otherCollections.map((collection) => (
              <Button key={collection} nativeButton={false} render={<Link to="/collections/$collectionId" params={{ collectionId: collection }} />} className="h-10 rounded-[10px] px-4 font-semibold">
                {m.learn_empty_browse({ collection: collectionTitle(collection) })}
              </Button>
            ))}
          </div>
        </section>
      )}
      {ready && mine.length > 0 && data && <Showcase packs={mine.map((pack) => pack.pack)} bests={data.bests} />}
    </div>
  )
}
