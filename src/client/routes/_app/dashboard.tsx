import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ArrowRightIcon } from "lucide-react"
import type { GemTier } from "@shared/awards"
import { ROUND_SIZE } from "@shared/learning/round"
import { daysBefore, streak } from "@shared/learning/streak"
import { Button } from "@/components/ui/button"
import { Gem, gemName } from "@/components/awards/gem"
import { ShareHint } from "@/components/profile/share-hint"
import { collectionIcon, collectionIds, collectionSummary, collectionTitle } from "@/components/learn/labels"
import { localized, type DatasetFile } from "@/lib/content"
import { datasetText, distinctDue, knownPercent, packGem, today, useLearnerStats, usePackSummaries, type LearnerStats, type PackSummary } from "@/lib/learning/stats"
import { useLearnToday } from "@/lib/learning/selection"
import { overviewQuery } from "@/lib/session"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { brand } from "@/lib/instance"

// The overview of the design canvas ("Desktop · Übersicht"): greeting, what is due today in the
// packs of "Learn now" with a bar per topic, the streak with the last 14 days, the topics with
// how well they are known and their best gem, and the weak spots.
export const Route = createFileRoute("/_app/dashboard")({
  staticData: { title: m.page_dashboard_title },
  component: Dashboard,
})

/** Rough time per card for the "≈ n min" estimate. */
const SECONDS_PER_CARD = 8

function Dashboard() {
  const summaries = usePackSummaries()
  const { userId } = summaries
  const overview = useQuery({ ...overviewQuery, enabled: !!userId })
  const stats = useLearnerStats(userId, !!userId)
  const day = today()
  const run = stats.data ? streak(stats.data.days.filter((d) => d.reviews > 0).map((d) => d.date), day) : null
  const packs = summaries.packs
  // What is due counts only the packs in "Learn now"; with none chosen yet the first pack with
  // new cards is where to begin.
  const learnToday = useLearnToday()
  const selected = packs.filter((pack) => learnToday.has(pack.pack.id))
  const ready = summaries.ready && learnToday.ready
  const due = distinctDue(selected)
  const dueTopics = selected.filter((pack) => pack.due > 0).sort((a, b) => b.due - a.due)
  const next = dueTopics[0] ?? selected.find((pack) => pack.levels.new > 0) ?? packs.find((pack) => pack.levels.new > 0)
  const name = overview.data?.username

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{userId && name ? m.dashboard_greeting({ name }) : m.dashboard_greeting_guest(brand)}</h1>
        <span className="text-sm text-muted-foreground">
          {new Intl.DateTimeFormat(getLocale(), { weekday: "long", day: "numeric", month: "long" }).format(new Date())}
          {run && ` · ${run.current ? m.dashboard_streak_line({ count: run.current }) : m.dashboard_streak_start()}`}
        </span>
      </div>
      {!userId && <p className="text-[13px] text-muted-foreground">{m.stats_signin()}</p>}
      <ShareHint username={userId ? (name ?? undefined) : undefined} />
      {summaries.progressError && <p className="text-[13px] text-warning">{m.progress_error()}</p>}

      <div className="flex flex-wrap gap-4">
        <section className="relative flex flex-[2_1_480px] flex-wrap items-stretch gap-7 overflow-hidden rounded-2xl border bg-card p-6 shadow-card" data-testid="due-card">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[16px_16px]" />
          <div aria-hidden="true" className="pointer-events-none absolute -top-[140px] -right-[120px] h-80 w-[360px] bg-[radial-gradient(closest-side,var(--brand-soft),transparent)]" />
          <div className="relative flex flex-[1_1_200px] flex-col justify-between gap-[18px]">
            <div className="flex flex-col gap-1.5">
              <span className="text-[13px] text-muted-foreground">{m.dashboard_due()}</span>
              <div className="flex flex-wrap items-baseline gap-2.5">
                <strong className="text-[64px] leading-[0.9] font-semibold tracking-[-0.05em]" data-testid="due-count">
                  {ready ? due : "–"}
                </strong>
                {ready && due > 0 && (
                  <span className="text-base text-muted-foreground">{dueTopics.length > 1 ? m.dashboard_due_topics({ topics: dueTopics.length }) : m.dashboard_due_cards({ count: due })}</span>
                )}
              </div>
              {ready && !due && <span className="text-sm text-muted-foreground">{m.dashboard_nothing_due()}</span>}
            </div>
            {due > 0 ? (
              <div className="flex flex-col items-start gap-2.5 max-md:items-stretch">
                <Button nativeButton={false} render={<Link to="/learn/round" />} className="h-11 rounded-[10px] px-[18px] font-semibold max-md:h-[52px] max-md:text-base" data-testid="learn-now">
                  {m.dashboard_learn_now()}
                  <ArrowRightIcon aria-hidden="true" />
                </Button>
                <span className="text-[13px] text-muted-foreground max-md:text-center">
                  {m.dashboard_round({ count: Math.min(due, ROUND_SIZE), minutes: Math.max(1, Math.ceil((Math.min(due, ROUND_SIZE) * SECONDS_PER_CARD) / 60)) })}
                </span>
              </div>
            ) : (
              next && (
                <Button nativeButton={false} render={<Link to="/topics/$packId" params={{ packId: next.pack.id }} />} className="h-11 self-start rounded-[10px] px-[18px] font-semibold">
                  {m.dashboard_learn_new()}
                  <ArrowRightIcon aria-hidden="true" />
                </Button>
              )
            )}
          </div>
          {dueTopics.length > 0 && (
            <div className="relative flex flex-[1_1_240px] flex-col justify-center gap-3">
              {dueTopics.slice(0, 4).map((pack) => (
                <div key={pack.pack.id} className="flex flex-col gap-1.5">
                  <div className="flex justify-between gap-3 text-[13px]">
                    <span className="truncate">{localized(pack.pack.title)}</span>
                    <span className="font-mono text-muted-foreground">{m.learn_due({ count: pack.due })}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                    <div className="h-full rounded-full bg-primary" style={{ width: `${(pack.due / dueTopics[0].due) * 100}%` }} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <StreakCard stats={stats.data ?? null} day={day} current={run?.current ?? null} record={run?.record ?? null} />
      </div>

      <h2 className="mt-1.5 text-[17px] font-semibold">{m.dashboard_topics()}</h2>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3.5">
        {collectionIds(packs.map((pack) => pack.pack)).map((collection) => (
          <TopicCard key={collection} collection={collection} packs={packs.filter((pack) => pack.pack.collection === collection)} bests={stats.data?.bests} signedIn={!!userId} />
        ))}
        {!summaries.ready && (
          <p className="text-sm text-muted-foreground" role="status">
            {m.session_loading()}
          </p>
        )}
      </div>

      {summaries.ready && <WeakSpots packs={packs} datasets={summaries.datasets} />}
    </div>
  )
}

function StreakCard(props: { stats: LearnerStats | null; day: string; current: number | null; record: number | null }) {
  const reviews = new Map(props.stats?.days.map((d) => [d.date, d.reviews]) ?? [])
  const days = Array.from({ length: 14 }, (_, i) => {
    const date = daysBefore(props.day, 13 - i)
    return { date, count: reviews.get(date) ?? 0 }
  })
  const dayLabel = new Intl.DateTimeFormat(getLocale(), { day: "numeric", month: "short" })
  return (
    <section className="flex flex-[1_1_260px] flex-col gap-3.5 rounded-2xl border bg-card p-6 shadow-card" data-testid="streak-card">
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] text-muted-foreground">{m.dashboard_streak()}</span>
        {props.record !== null && <span className="font-mono text-xs text-muted-foreground-2">{m.dashboard_streak_record({ count: props.record })}</span>}
      </div>
      <strong className="text-[40px] leading-none font-semibold tracking-[-0.04em]" data-testid="streak">
        {props.current === null ? "–" : m.dashboard_days({ count: props.current })}
      </strong>
      <div className="mt-auto grid grid-cols-7 gap-[5px]" role="img" aria-label={m.dashboard_activity()}>
        {days.map((d) => (
          <span
            key={d.date}
            title={m.stats_day({ date: dayLabel.format(new Date(`${d.date}T12:00:00`)), count: d.count })}
            className={cn("aspect-square rounded-[5px]", d.count === 0 ? "bg-secondary" : d.count < 10 ? "bg-brand-line" : d.count < 30 ? "bg-brand-text" : "bg-primary")}
          />
        ))}
      </div>
    </section>
  )
}

/** A collection (geography, ...) with how well it is known overall and its best gem. */
function TopicCard({ collection, packs, bests, signedIn }: { collection: string; packs: PackSummary[]; bests: LearnerStats["bests"] | undefined; signedIn: boolean }) {
  const Icon = collectionIcon(collection)
  const due = packs.reduce((sum, pack) => sum + pack.due, 0)
  const cards = packs.reduce((sum, pack) => sum + pack.cards, 0)
  const levels = { new: 0, learning: 0, consolidated: 0, mastered: 0 }
  for (const pack of packs) for (const level of Object.keys(levels) as (keyof typeof levels)[]) levels[level] += pack.levels[level]
  const percent = knownPercent(levels, cards)
  const gem = Math.max(0, ...packs.map((pack) => packGem(bests, pack.pack.id))) as GemTier
  const groups = new Set(packs.map((pack) => pack.pack.group)).size
  return (
    <Link
      to="/collections/$collectionId"
      params={{ collectionId: collection }}
      className="flex flex-col gap-3.5 rounded-2xl border bg-card p-[18px] shadow-card transition-opacity hover:opacity-85"
      data-testid={`topic-${collection}`}
    >
      <div className="flex items-start justify-between">
        <span className="inline-flex size-10 items-center justify-center rounded-[11px] border border-brand-line bg-brand-soft text-brand-text">
          <Icon aria-hidden="true" className="size-5" />
        </span>
        <span className={cn("rounded-full px-[9px] py-[3px] text-xs font-medium", due ? "bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground")}>
          {due ? m.learn_due({ count: due }) : m.dashboard_topic_done()}
        </span>
      </div>
      <div className="flex flex-col gap-[3px]">
        <strong className="text-[15px] font-semibold">{collectionTitle(collection)}</strong>
        <span className="text-[13px] text-muted-foreground">{collectionSummary(collection, groups, packs.length)}</span>
      </div>
      <div className="flex items-center gap-2.5">
        <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
        </div>
        <span className="font-mono text-xs text-muted-foreground" data-testid="topic-percent">
          {percent}%
        </span>
        {signedIn && <Gem tier={gem} size={22} label={`${m.gem_shelf()}: ${gemName(gem)}`} />}
      </div>
    </Link>
  )
}

function WeakSpots({ packs, datasets }: { packs: PackSummary[]; datasets: Map<string, DatasetFile> }) {
  const seen = new Set<string>()
  const weak = packs
    .flatMap((pack) => pack.weak.map((card) => ({ ...card, pack })))
    .sort((a, b) => a.recall - b.recall || b.lapses - a.lapses)
    .filter((card) => {
      const id = `${card.pack.pack.dataset}:${card.itemKey}`
      if (seen.has(id)) return false
      seen.add(id)
      return true
    })
    .slice(0, 6)
  const first = weak[0]
  return (
    <section className="flex flex-col gap-3.5 rounded-2xl border bg-card p-[18px] shadow-card" data-testid="weak-spots">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-[3px]">
          <h2 className="text-[15px] font-semibold">{m.dashboard_weak()}</h2>
          <span className="text-[13px] text-muted-foreground">{first ? m.dashboard_weak_hint() : m.dashboard_weak_none()}</span>
        </div>
        {first && (
          <Button
            nativeButton={false}
            variant="outline"
            render={<Link to="/learn/$packId" params={{ packId: first.pack.pack.id }} search={{ exercise: first.exerciseId }} />}
            className="h-9 shrink-0 rounded-[9px] border-border-strong bg-transparent px-3.5 font-medium"
          >
            {m.dashboard_weak_practice()}
            <ArrowRightIcon aria-hidden="true" />
          </Button>
        )}
      </div>
      {first && (
        <ul className="flex flex-wrap gap-2">
          {weak.map((card, i) => (
            <li
              key={`${card.pack.pack.id}:${card.exerciseId}:${card.itemKey}`}
              className="inline-flex items-center gap-2 rounded-full border bg-secondary py-[5px] pr-3 pl-2.5 text-[13px]"
              data-weak={i < 2 ? "most" : "some"}
            >
              <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", i < 2 ? "bg-destructive" : "bg-muted-foreground-2")} />
              {datasetText(datasets, card.pack.pack.dataset, card.itemKey)}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
