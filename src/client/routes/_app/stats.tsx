import { createFileRoute, Link } from "@tanstack/react-router"
import { DIFFICULTIES, MODULES_WITH_DIFFICULTY } from "@shared/exercises/registry"
import { gemTier, nextGem, type GemTier } from "@shared/awards"
import type { ProgressLevel } from "@shared/learning/fsrs"
import { daysBefore, streak } from "@shared/learning/streak"
import { Gem, gemName } from "@/components/awards/gem"
import { clock, difficultyTitle, exerciseTitle, levelTitle } from "@/components/learn/labels"
import { localized, type ContentPack } from "@/lib/content"
import { datasetText, formatDuration, today, useLearnerStats, usePackSummaries, type LearnerStats, type PackSummary } from "@/lib/learning/stats"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// Statistics: totals, the last 30 days, every topic with its levels and its gem shelf (one gem per
// exercise and difficulty, from the best complete time trial), the treasure chest of all gems and
// the most frequent mix-ups. Gem rows follow the design canvas ("Edelsteine · Im Einsatz").
export const Route = createFileRoute("/_app/stats")({
  staticData: { title: m.page_statistics_title },
  component: StatsPage,
})

const LEVELS: ProgressLevel[] = ["mastered", "consolidated", "learning", "new"]
const levelBar: Record<ProgressLevel, string> = {
  new: "bg-level-new",
  learning: "bg-level-learning",
  consolidated: "bg-level-consolidated",
  mastered: "bg-level-mastered",
}

const percentFormat = () => new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 })

function StatsPage() {
  const summaries = usePackSummaries()
  const { userId } = summaries
  const stats = useLearnerStats(userId, !!userId)
  const data = stats.data ?? null
  const day = today()
  const run = data ? streak(data.days.filter((d) => d.reviews > 0).map((d) => d.date), day) : null
  const since = daysBefore(day, 29)
  const recent = data?.days.filter((d) => d.date >= since) ?? []
  const recentReviews = recent.reduce((sum, d) => sum + d.reviews, 0)
  const recentCorrect = recent.reduce((sum, d) => sum + d.correct, 0)

  const tiles = [
    { label: m.stats_answers(), value: data ? new Intl.NumberFormat(getLocale()).format(data.totals.reviews) : "–", id: "answers" },
    { label: m.stats_accuracy(), value: data && recentReviews ? `${Math.round((recentCorrect / recentReviews) * 100)} %` : "–", id: "accuracy" },
    { label: m.stats_time(), value: data ? formatDuration(data.totals.durationMs) : "–", id: "time" },
    {
      label: m.dashboard_streak(),
      value: run ? m.dashboard_days({ count: run.current }) : "–",
      note: run ? m.dashboard_streak_record({ count: run.record }) : undefined,
      id: "streak",
    },
  ]

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{m.page_statistics_title()}</h1>
        <p className="text-sm text-muted-foreground">{m.stats_lead()}</p>
      </div>
      {!userId && <p className="text-[13px] text-muted-foreground">{m.stats_signin()}</p>}
      {stats.isError && <p className="text-[13px] text-warning">{m.stats_error()}</p>}

      <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {tiles.map((tile) => (
          <div key={tile.id} className="flex flex-col gap-1 rounded-[14px] border bg-card px-4 py-3.5 shadow-card">
            <dt className="text-xs text-muted-foreground">{tile.label}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2 text-2xl font-semibold tracking-[-0.03em]" data-testid={`stat-${tile.id}`}>
              {tile.value}
              {tile.note && <span className="font-mono text-xs font-normal tracking-normal text-muted-foreground-2">{tile.note}</span>}
            </dd>
          </div>
        ))}
      </dl>

      {data && <Activity days={data.days} day={day} />}

      <section className="flex flex-col gap-3">
        <h2 className="text-[17px] font-semibold">{m.stats_topics()}</h2>
        {!summaries.ready && (
          <p className="text-sm text-muted-foreground" role="status">
            {m.session_loading()}
          </p>
        )}
        <div className="grid gap-3.5 lg:grid-cols-2">
          {summaries.packs.map((pack) => (
            <TopicStats key={pack.pack.id} pack={pack} bests={data?.bests ?? null} />
          ))}
        </div>
      </section>

      {data && (
        <div className="grid items-start gap-3.5 lg:grid-cols-2">
          <Treasure bests={data.bests} packs={summaries.packs.map((p) => p.pack)} />
          <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card" data-testid="confusions">
            <h2 className="text-[15px] font-semibold">{m.stats_confusions()}</h2>
            {data.confusions.length === 0 ? (
              <p className="text-[13px] text-muted-foreground">{m.stats_confusions_empty()}</p>
            ) : (
              <ul className="flex flex-col">
                {data.confusions.map((c) => (
                  <li key={`${c.datasetId}:${c.itemKey}:${c.givenKey}`} className="flex items-center justify-between gap-3 py-2 text-sm [&:not(:last-child)]:border-b">
                    <span>
                      {m.stats_confusion({
                        wanted: datasetText(summaries.datasets, c.datasetId, c.itemKey),
                        given: datasetText(summaries.datasets, c.datasetId, c.givenKey),
                      })}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">{c.count}×</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  )
}

function Activity({ days, day }: { days: LearnerStats["days"]; day: string }) {
  const reviews = new Map(days.map((d) => [d.date, d.reviews]))
  const bars = Array.from({ length: 30 }, (_, i) => {
    const date = daysBefore(day, 29 - i)
    return { date, count: reviews.get(date) ?? 0 }
  })
  const max = Math.max(1, ...bars.map((bar) => bar.count))
  const label = new Intl.DateTimeFormat(getLocale(), { day: "numeric", month: "short" })
  const at = (date: string) => label.format(new Date(`${date}T12:00:00`))
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold">{m.stats_activity()}</h2>
        <span className="font-mono text-xs text-muted-foreground">{max > 1 ? max : ""}</span>
      </div>
      <div className="flex h-32 items-end gap-[3px]" role="img" aria-label={m.stats_activity_label()} data-testid="activity">
        {bars.map((bar) => (
          <span
            key={bar.date}
            title={m.stats_day({ date: at(bar.date), count: bar.count })}
            className={cn("min-h-[3px] flex-1 rounded-[3px]", bar.count ? "bg-primary" : "bg-secondary")}
            style={{ height: `${(bar.count / max) * 100}%` }}
          />
        ))}
      </div>
      <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
        <span>{at(bars[0].date)}</span>
        <span>{at(day)}</span>
      </div>
    </section>
  )
}

/** One gem slot per exercise and, for modules with levels, per difficulty. */
function gemSlots(pack: ContentPack) {
  return pack.exercises.flatMap((exercise) => {
    const leveled = exercise.modules.some((module) => MODULES_WITH_DIFFICULTY.includes(module.type))
    return leveled ? DIFFICULTIES.map((difficulty) => ({ exerciseId: exercise.id, difficulty: difficulty as string })) : [{ exerciseId: exercise.id, difficulty: "" }]
  })
}

function TopicStats({ pack, bests }: { pack: PackSummary; bests: LearnerStats["bests"] | null }) {
  const format = percentFormat()
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card" data-testid={`stats-${pack.pack.id}`}>
      <header className="flex items-baseline justify-between gap-3 border-b bg-secondary px-4 py-3.5">
        <Link to="/topics/$packId" params={{ packId: pack.pack.id }} className="text-[15px] font-semibold hover:underline">
          {localized(pack.pack.title)}
        </Link>
        <span className="font-mono text-xs text-muted-foreground">{m.stats_known({ percent: pack.percent })}</span>
      </header>
      <div className="flex flex-col gap-2.5 px-4 pt-4">
        <div className="flex h-2.5 overflow-hidden rounded-full bg-secondary" role="img" aria-label={LEVELS.map((level) => `${levelTitle(level)}: ${pack.levels[level]}`).join(", ")}>
          {LEVELS.map((level) => (
            <span key={level} className={levelBar[level]} style={{ width: `${pack.cards ? (pack.levels[level] / pack.cards) * 100 : 0}%` }} />
          ))}
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          {LEVELS.map((level) => (
            <li key={level} className="flex items-center gap-1.5">
              <span aria-hidden="true" className={cn("size-2 rounded-full", levelBar[level])} />
              {levelTitle(level)} <span className="font-mono">{pack.levels[level]}</span>
            </li>
          ))}
        </ul>
      </div>
      {bests && (
        <div className="flex flex-col gap-1.5 p-2.5 pt-3.5">
          <span className="px-1.5 text-xs text-muted-foreground">{m.gem_shelf()}</span>
          {gemSlots(pack.pack).map((slot) => {
            const best = bests.find((b) => b.packId === pack.pack.id && b.exerciseId === slot.exerciseId && b.format === "time-trial" && b.difficulty === slot.difficulty)
            const tier: GemTier = best ? gemTier(best.scorePercent) : 0
            const next = best ? nextGem(best.scorePercent) : null
            const name = [exerciseTitle(slot.exerciseId), slot.difficulty ? difficultyTitle(slot.difficulty as (typeof DIFFICULTIES)[number]) : null].filter(Boolean).join(" · ")
            return (
              <div
                key={`${slot.exerciseId}:${slot.difficulty}`}
                className="relative flex h-11 items-center gap-2.5 overflow-hidden rounded-[10px] border bg-background pr-2.5 pl-3"
                data-testid={`gem-${slot.exerciseId}-${slot.difficulty || "all"}`}
                data-tier={tier}
                title={next ? m.gem_next({ missing: format.format(next.missing), gem: gemName(next.tier) }) : best ? m.gem_top() : undefined}
              >
                <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-brand-soft" style={{ width: `${best?.scorePercent ?? 0}%` }} />
                <span className="relative flex-1 truncate text-sm font-medium">{name}</span>
                <span className="relative font-mono text-[13px] font-semibold">{best ? `${format.format(best.scorePercent)}%` : "–"}</span>
                {best && <span className="relative hidden font-mono text-xs text-muted-foreground sm:inline">{clock(best.timeMs)}</span>}
                <Gem tier={tier} className="relative" label={`${name}: ${gemName(tier)}`} />
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

function Treasure({ bests, packs }: { bests: LearnerStats["bests"]; packs: ContentPack[] }) {
  const earned = bests
    .map((best) => ({ ...best, tier: gemTier(best.scorePercent) }))
    .filter((best) => best.tier > 0)
    .sort((a, b) => b.tier - a.tier || b.scorePercent - a.scorePercent)
  const title = (packId: string) => localized(packs.find((pack) => pack.id === packId)?.title) || packId
  return (
    <section className="relative flex flex-col gap-3 overflow-hidden rounded-2xl border bg-card p-5 shadow-card" data-testid="treasure">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[18px_18px]" />
      <h2 className="relative text-[15px] font-semibold">{m.stats_treasure()}</h2>
      {earned.length === 0 ? (
        <p className="relative text-[13px] text-muted-foreground">{m.stats_gems_empty()}</p>
      ) : (
        <ul className="relative flex flex-wrap gap-2">
          {earned.map((best) => {
            const label = [gemName(best.tier), title(best.packId), exerciseTitle(best.exerciseId), best.difficulty ? difficultyTitle(best.difficulty as (typeof DIFFICULTIES)[number]) : null]
              .filter(Boolean)
              .join(" · ")
            return (
              <li key={`${best.packId}:${best.exerciseId}:${best.difficulty}`} title={label}>
                <Gem tier={best.tier} size={36} label={label} />
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
