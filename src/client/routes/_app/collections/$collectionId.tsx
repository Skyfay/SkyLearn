import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowRightIcon } from "lucide-react"
import { GEM_THRESHOLDS, type GemTier } from "@shared/awards"
import { Button } from "@/components/ui/button"
import { Gem, gemName } from "@/components/awards/gem"
import { collectionIcon, collectionTitle, groupTitle } from "@/components/learn/labels"
import { localized } from "@/lib/content"
import { collectionGroups, GAME_MODES, knownInMode, modeRow, type CollectionGroup, type GameMode, type ModeRow } from "@/lib/learning/collections"
import { useLearnerStats, usePackSummaries, type LearnerStats, type PackSummary } from "@/lib/learning/stats"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// The overview of a collection, from the design canvas ("Geografie nach Regionen" and "nach
// Übungsart"): a card per region with a row per pack (countries, flags, capitals) showing how
// well it is known and its best gem in the chosen game mode, or the packs grouped by exercise.

type View = "group" | "kind"

interface CollectionSearch {
  view?: View
  mode?: GameMode
}

export const Route = createFileRoute("/_app/collections/$collectionId")({
  staticData: { title: m.nav_topics },
  validateSearch: (search: Record<string, unknown>): CollectionSearch => ({
    view: search.view === "kind" ? "kind" : undefined,
    mode: (GAME_MODES as readonly unknown[]).includes(search.mode) ? (search.mode as GameMode) : undefined,
  }),
  component: CollectionPage,
})

const modeTitle: Record<GameMode, () => string> = {
  "map-tap": m.mode_map,
  "type-in": m.mode_type_in,
  "multiple-choice": m.mode_multiple_choice,
}

function CollectionPage() {
  const { collectionId } = Route.useParams()
  const search = Route.useSearch()
  const view = search.view ?? "group"
  const mode = search.mode ?? "map-tap"
  const summaries = usePackSummaries()
  const stats = useLearnerStats(summaries.userId, !!summaries.userId)
  const bests = stats.data?.bests
  const exists = summaries.index?.packs.some((pack) => pack.collection === collectionId)
  if (summaries.index && !exists) return <p className="text-sm text-muted-foreground">{m.session_not_found()}</p>

  const groups = collectionGroups(summaries.packs, collectionId, summaries.datasets)
  const packs = groups.flatMap((group) => group.packs)
  const cards = groups.reduce((sum, group) => sum + group.cards, 0)
  const known = groups.reduce((sum, group) => sum + group.levels.consolidated + group.levels.mastered, 0)
  const due = groups.reduce((sum, group) => sum + group.due, 0)
  const next = [...packs].sort((a, b) => b.due - a.due).find((pack) => pack.due > 0) ?? packs.find((pack) => pack.levels.new > 0)
  const Icon = collectionIcon(collectionId)
  const packCount = summaries.index?.packs.filter((pack) => pack.collection === collectionId).length ?? 0
  const groupCount = new Set(summaries.index?.packs.filter((pack) => pack.collection === collectionId).map((pack) => pack.group)).size

  return (
    <div className="flex flex-col gap-7">
      <section className="relative flex flex-wrap items-center justify-between gap-5 overflow-hidden rounded-[18px] border bg-card p-6 shadow-card">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[16px_16px]" />
        <div aria-hidden="true" className="pointer-events-none absolute -top-40 -right-[100px] h-[360px] w-[420px] bg-[radial-gradient(closest-side,var(--brand-soft),transparent)]" />
        <div className="relative flex items-center gap-[18px]">
          <span className="inline-flex size-16 flex-none items-center justify-center rounded-2xl border border-brand-line bg-brand-soft text-brand-text">
            <Icon aria-hidden="true" className="size-[30px]" />
          </span>
          <div className="flex flex-col gap-1">
            <h1 className="text-[30px] font-semibold tracking-[-0.03em]">{collectionTitle(collectionId)}</h1>
            <span className="text-sm text-muted-foreground">{m.collection_summary({ groups: groupCount, packs: packCount })}</span>
          </div>
        </div>
        <div className="relative flex flex-wrap items-center gap-[22px]">
          <div className="flex gap-[22px]">
            <Stat label={m.collection_known()} value={summaries.ready ? `${cards ? Math.round((known / cards) * 100) : 0}%` : "–"} testId="collection-known" />
            <Stat label={m.collection_due_today()} value={summaries.ready ? String(due) : "–"} testId="collection-due" />
          </div>
          {next && (
            <Button
              nativeButton={false}
              render={<Link to="/learn/$packId" params={{ packId: next.pack.id }} search={{ exercise: (next.exercises.find((e) => e.due > 0) ?? next.exercises[0]).id }} />}
              className="h-[42px] rounded-[10px] px-4 font-semibold"
            >
              {due ? m.pack_learn_due({ count: due }) : m.dashboard_learn_new()}
              <ArrowRightIcon aria-hidden="true" />
            </Button>
          )}
        </div>
      </section>

      {!summaries.userId && summaries.ready && <p className="-mt-3 text-[13px] text-muted-foreground">{m.guest_note()}</p>}
      {summaries.progressError && <p className="-mt-3 text-[13px] text-warning">{m.progress_error()}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3.5">
        <Segmented
          label={m.collection_view()}
          name="view"
          value={view}
          options={[
            ["group", m.collection_view_group()],
            ["kind", m.collection_view_kind()],
          ]}
          to={(id) => ({ view: id === "kind" ? ("kind" as const) : undefined, mode: search.mode })}
        />
        <Segmented
          label={m.collection_mode()}
          name="mode"
          value={mode}
          options={GAME_MODES.map((id) => [id, modeTitle[id]()] as [GameMode, string])}
          to={(id) => ({ view: search.view, mode: id === "map-tap" ? undefined : id })}
        />
      </div>

      {!summaries.ready ? (
        <p className="text-sm text-muted-foreground" role="status">
          {m.session_loading()}
        </p>
      ) : view === "group" ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3.5">
          {groups.map((group) => (
            <GroupCard key={group.id} group={group} mode={mode} bests={bests} signedIn={!!summaries.userId} />
          ))}
        </div>
      ) : (
        <KindSections groups={groups} mode={mode} bests={bests} signedIn={!!summaries.userId} />
      )}

      {summaries.ready && <Legend />}
    </div>
  )
}

function Stat({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-xs text-muted-foreground">{label}</span>
      <strong className="text-[22px] font-semibold tracking-[-0.03em]" data-testid={testId}>
        {value}
      </strong>
    </div>
  )
}

/** A row of links that look like a segmented control; the choice lives in the URL. */
function Segmented<T extends string>(props: { label: string; name: string; value: T; options: [T, string][]; to: (id: T) => CollectionSearch }) {
  const { collectionId } = Route.useParams()
  return (
    <nav aria-label={props.label} className="flex items-center gap-3">
      <span className="text-[13px] text-muted-foreground">{props.label}</span>
      <div className="inline-flex gap-1 rounded-[11px] border bg-secondary p-1">
        {props.options.map(([id, title]) => {
          const current = id === props.value
          return (
            <Link
              key={id}
              to="/collections/$collectionId"
              params={{ collectionId }}
              search={props.to(id)}
              replace
              aria-current={current ? "true" : undefined}
              data-testid={`${props.name}-${id}`}
              className={cn(
                "inline-flex h-9 items-center rounded-lg px-3 text-[13px] font-medium md:h-8",
                current ? "bg-card text-foreground shadow-card" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {title}
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

function GroupCard({ group, mode, bests, signedIn }: { group: CollectionGroup; mode: GameMode; bests: LearnerStats["bests"] | undefined; signedIn: boolean }) {
  const rows = group.packs.map((pack) => modeRow(pack, mode, bests))
  const dotsRow = rows.find((row) => row.exerciseIds.length) ?? null
  const known = dotsRow ? knownInMode(dotsRow) : null
  const count = group.keys.length
  const size = count > 100 ? 5 : count > 40 ? 8 : 11
  return (
    <section id={group.id} className="flex scroll-mt-20 flex-col overflow-hidden rounded-2xl border bg-card shadow-card" data-testid={`group-${group.id}`}>
      <div className="flex h-32 flex-col justify-between gap-2 border-b bg-secondary px-4 py-3.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">{groupTitle(group.id)}</h2>
          <span className="font-mono text-[11px] text-muted-foreground">{m.pack_items({ count })}</span>
        </div>
        <div aria-hidden="true" className={cn("flex flex-wrap content-end", count > 100 ? "gap-[3px]" : "gap-1")}>
          {group.keys.map((key) => (
            <span key={key} className={cn("rounded-full", known?.has(key) ? "bg-primary" : "bg-border-strong")} style={{ width: size, height: size }} />
          ))}
        </div>
      </div>
      <div className="flex flex-col gap-1.5 p-2.5">
        {rows.map((row) => (
          <PackRow key={row.pack.pack.id} row={row} mode={mode} title={localized(row.pack.pack.shortTitle ?? row.pack.pack.title)} signedIn={signedIn} />
        ))}
      </div>
    </section>
  )
}

function PackRow({ row, mode, title, signedIn }: { row: ModeRow; mode: GameMode; title: string; signedIn: boolean }) {
  const testId = `row-${row.pack.pack.id}`
  if (!row.exerciseIds.length) {
    return (
      <div className="flex h-11 items-center gap-2.5 rounded-[10px] border border-dashed px-3 text-muted-foreground-2" data-testid={testId} data-available="false" title={m.collection_mode_missing()}>
        <span className="flex-1 text-sm font-medium">{title}</span>
        <span className="font-mono text-xs">{m.collection_soon()}</span>
      </div>
    )
  }
  return (
    <Link
      to="/learn/$packId"
      params={{ packId: row.pack.pack.id }}
      search={{ exercise: row.exerciseIds[0], ...(mode === "map-tap" ? {} : { answer: mode }) }}
      aria-label={`${localized(row.pack.pack.title)}: ${row.percent}%`}
      className="relative flex h-11 items-center gap-2.5 overflow-hidden rounded-[10px] border bg-background pr-2.5 pl-3 transition-colors hover:border-brand-line"
      data-testid={testId}
      data-available="true"
      data-percent={row.percent}
    >
      <span aria-hidden="true" className="absolute inset-y-0 left-0 bg-brand-soft" style={{ width: `${row.percent}%` }} />
      <span className="relative flex-1 truncate text-sm font-medium">{title}</span>
      {row.due > 0 && <span className="relative rounded-full bg-brand-soft px-2 py-px text-[11px] font-medium text-brand-text">{m.learn_due({ count: row.due })}</span>}
      <span className={cn("relative font-mono text-[13px] font-semibold", row.percent ? "text-foreground" : "text-muted-foreground-2")}>{row.percent}%</span>
      {signedIn && <Gem tier={row.gem} size={22} label={`${m.gem_shelf()}: ${gemName(row.gem)}`} className="relative" />}
    </Link>
  )
}

/** "By exercise": one section per kind of pack (countries, flags, capitals), a card per region. */
function KindSections({ groups, mode, bests, signedIn }: { groups: CollectionGroup[]; mode: GameMode; bests: LearnerStats["bests"] | undefined; signedIn: boolean }) {
  const kinds: { title: string; packs: PackSummary[] }[] = []
  for (const pack of groups.flatMap((group) => group.packs)) {
    const title = localized(pack.pack.shortTitle ?? pack.pack.title)
    const kind = kinds.find((entry) => entry.title === title)
    if (kind) kind.packs.push(pack)
    else kinds.push({ title, packs: [pack] })
  }
  const order = new Map(groups.map((group, index) => [group.id, index]))
  return (
    <>
      {kinds.map((kind) => {
        const rows = kind.packs.sort((a, b) => order.get(a.pack.group)! - order.get(b.pack.group)!).map((pack) => modeRow(pack, mode, bests))
        const cards = rows.reduce((sum, row) => sum + row.exerciseIds.length * row.pack.keys.length, 0)
        const percent = cards ? Math.round(rows.reduce((sum, row) => sum + row.percent * row.exerciseIds.length * row.pack.keys.length, 0) / cards) : 0
        return (
          <section key={kind.title} className="flex flex-col gap-3.5" data-testid={`kind-${kind.packs[0].pack.id}`}>
            <div className="flex flex-wrap items-end justify-between gap-2.5">
              <h2 className="text-lg font-semibold tracking-[-0.02em]">{kind.title}</h2>
              <div className="flex min-w-[200px] items-center gap-2.5">
                <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-secondary">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${percent}%` }} />
                </div>
                <span className="font-mono text-xs text-muted-foreground">{percent}%</span>
              </div>
            </div>
            <div className="grid grid-cols-[repeat(auto-fill,minmax(210px,1fr))] gap-3.5">
              {rows.map((row) => (
                <KindCard key={row.pack.pack.id} row={row} signedIn={signedIn} />
              ))}
            </div>
          </section>
        )
      })}
    </>
  )
}

function KindCard({ row, signedIn }: { row: ModeRow; signedIn: boolean }) {
  const available = row.exerciseIds.length > 0
  return (
    <Link
      to="/topics/$packId"
      params={{ packId: row.pack.pack.id }}
      className={cn("flex flex-col gap-2.5 rounded-2xl border bg-card px-4 pt-3.5 pb-4 shadow-card transition-opacity hover:opacity-85", !available && "opacity-60")}
      data-testid={`card-${row.pack.pack.id}`}
    >
      <div className="flex items-start justify-between gap-2">
        <strong className="text-[15px] font-semibold">{groupTitle(row.pack.pack.group)}</strong>
        {(!available || row.due > 0) && (
          <span className={cn("flex-none rounded-full px-2 py-0.5 text-xs font-medium", row.due ? "bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground")}>
            {available ? m.learn_due({ count: row.due }) : m.collection_soon()}
          </span>
        )}
      </div>
      <span className="text-[13px] text-muted-foreground">{localized(row.pack.pack.title)}</span>
      <div className="flex items-center gap-2.5">
        <div className="h-[5px] flex-1 overflow-hidden rounded-full bg-secondary">
          <div className="h-full rounded-full bg-primary" style={{ width: `${row.percent}%` }} />
        </div>
        <span className="font-mono text-xs text-muted-foreground">
          {m.pack_items({ count: row.pack.keys.length })} · {row.percent}%
        </span>
        {signedIn && <Gem tier={row.gem} size={20} label={`${m.gem_shelf()}: ${gemName(row.gem)}`} />}
      </div>
    </Link>
  )
}

function Legend() {
  return (
    <div className="flex flex-wrap items-center gap-[18px] rounded-xl border px-4 py-3.5 text-[13px] text-muted-foreground">
      <span className="font-medium text-foreground">{m.collection_legend()}</span>
      {GEM_THRESHOLDS.map((threshold, index) => {
        const tier = (index + 1) as GemTier
        return (
          <span key={tier} className="inline-flex items-center gap-2">
            <Gem tier={tier} size={20} decorative />
            {gemName(tier)} {m.gem_from({ percent: threshold })}
          </span>
        )
      })}
      <span className="flex-1" />
      <span>{m.collection_dots()}</span>
    </div>
  )
}
