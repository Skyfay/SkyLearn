import { createFileRoute, Link } from "@tanstack/react-router"
import { ArrowRightIcon } from "lucide-react"
import { GEM_THRESHOLDS, type GemTier } from "@shared/awards"
import { NotFoundContent } from "@/components/layout/not-found"
import { Button } from "@/components/ui/button"
import { Gem, gemName } from "@/components/awards/gem"
import { CollectionMobile } from "@/components/learn/collection-mobile"
import { fadeLeft, GroupMotif, RegionOutline } from "@/components/learn/motifs"
import { KnownBar, knownCounts, KnownOf } from "@/components/learn/known-bar"
import { collectionIcon, collectionSummary, collectionTitle, groupTitle, packKind } from "@/components/learn/labels"
import { localized } from "@/lib/content"
import { collectionGroups, GAME_MODES, modeRow, type CollectionGroup, type GameMode, type ModeRow } from "@/lib/learning/collections"
import { useLearnerStats, usePackSummaries, type LearnerStats } from "@/lib/learning/stats"
import { cn } from "@/lib/utils"
import { useIsMobile } from "@/hooks/use-mobile"
import { m } from "@/paraglide/messages.js"

// The overview of a collection, from the design canvas ("Geografie nach Regionen"): a card per
// region with a row per pack (countries, flags, capitals) showing how well it is known and its
// best gem in the chosen game mode. With ?kind=flags (the sidebar's entries under a collection)
// only the packs of that kind, still a card per region. Phones get their own layout with a
// selector for the kind (components/learn/collection-mobile.tsx).

interface CollectionSearch {
  kind?: string
  mode?: GameMode
}

export const Route = createFileRoute("/_app/collections/$collectionId")({
  staticData: { title: m.nav_topics },
  validateSearch: (search: Record<string, unknown>): CollectionSearch => ({
    kind: typeof search.kind === "string" && /^[a-z0-9-]+$/.test(search.kind) ? search.kind : undefined,
    mode: (GAME_MODES as readonly unknown[]).includes(search.mode) ? (search.mode as GameMode) : undefined,
  }),
  component: CollectionPage,
})

const modeTitle: Record<GameMode, () => string> = {
  "map-tap": m.mode_map,
  "table-tap": m.mode_table,
  "type-in": m.mode_type_in,
  "multiple-choice": m.mode_multiple_choice,
  order: m.mode_order,
}

function CollectionPage() {
  const { collectionId } = Route.useParams()
  const search = Route.useSearch()
  const summaries = usePackSummaries()
  const stats = useLearnerStats(summaries.userId, !!summaries.userId)
  const isMobile = useIsMobile()
  const bests = stats.data?.bests
  const own = summaries.index?.packs.filter((pack) => pack.collection === collectionId && (!search.kind || packKind(pack) === search.kind)) ?? []
  // Only the game modes some pack here can be played in (mythology has no map), the ones most packs
  // can be played in first: the first is the default, so space opens in a mode every pack has.
  const coverage = (id: GameMode) => own.filter((pack) => pack.exercises.some((exercise) => exercise.modules.some((module) => module.type === id))).length
  const modes = GAME_MODES.filter((id) => coverage(id) > 0).sort((a, b) => coverage(b) - coverage(a))
  const defaultMode = modes[0] ?? "map-tap"
  const mode = search.mode && modes.includes(search.mode) ? search.mode : defaultMode
  if (summaries.index && !own.length) return <NotFoundContent className="mx-auto py-12 md:py-20" />
  if (isMobile) return <CollectionMobile collectionId={collectionId} kind={search.kind} summaries={summaries} mode={defaultMode} bests={bests} signedIn={!!summaries.userId} />

  const groups = collectionGroups(summaries.packs, collectionId, search.kind)
  const packs = groups.flatMap((group) => group.packs)
  const cards = groups.reduce((sum, group) => sum + group.cards, 0)
  const known = groups.reduce((sum, group) => sum + group.levels.consolidated + group.levels.mastered, 0)
  const due = groups.reduce((sum, group) => sum + group.due, 0)
  const next = [...packs].sort((a, b) => b.due - a.due).find((pack) => pack.due > 0) ?? packs.find((pack) => pack.levels.new > 0)
  const Icon = collectionIcon(collectionId)
  const groupCount = new Set(own.map((pack) => pack.group)).size
  const kindPack = search.kind ? own[0] : undefined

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
            <h1 className="text-[30px] font-semibold tracking-[-0.03em]">{kindPack ? localized(kindPack.shortTitle ?? kindPack.title) : collectionTitle(collectionId)}</h1>
            <span className="text-sm text-muted-foreground">
              {kindPack ? `${collectionTitle(collectionId)} · ` : ""}
              {groupCount > 1 ? collectionSummary(collectionId, groupCount, own.length) : m.pack_items({ count: groups[0]?.keys.length ?? 0 })}
            </span>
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
              render={
                due ? (
                  <Link to="/learn/round" search={{ packs: packs.filter((pack) => pack.due > 0).map((pack) => pack.pack.id).join(",") }} />
                ) : (
                  <Link to="/topics/$packId" params={{ packId: next.pack.id }} />
                )
              }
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

      <div className="flex flex-wrap items-center justify-end gap-3.5">
        <Segmented
          label={m.collection_mode()}
          name="mode"
          value={mode}
          options={modes.map((id) => [id, modeTitle[id]()] as [GameMode, string])}
          to={(id) => ({ kind: search.kind, mode: id === defaultMode ? undefined : id })}
        />
      </div>

      {!summaries.ready ? (
        <p className="text-sm text-muted-foreground" role="status">
          {m.session_loading()}
        </p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(230px,1fr))] gap-3.5">
          {groups.map((group) => (
            <GroupCard key={group.id} group={group} hasMap={!!summaries.index?.maps?.[group.id]} mode={mode} bests={bests} signedIn={!!summaries.userId} />
          ))}
        </div>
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

function GroupCard({ group, hasMap, mode, bests, signedIn }: { group: CollectionGroup; hasMap: boolean; mode: GameMode; bests: LearnerStats["bests"] | undefined; signedIn: boolean }) {
  const rows = group.packs.map((pack) => modeRow(pack, mode, bests))
  const barRow = rows.find((row) => row.exerciseIds.length) ?? null
  const count = group.keys.length
  return (
    <section id={group.id} className="flex scroll-mt-20 flex-col overflow-hidden rounded-2xl border bg-card shadow-card" data-testid={`group-${group.id}`}>
      <div className="relative flex h-[136px] flex-col justify-between gap-2 overflow-hidden border-b px-4 py-3.5">
        {/* The region's outline, or for collections without maps their motif, only as a faint watermark. */}
        <RegionOutline id={group.id} className="absolute -top-1.5 -right-2.5 h-[108px] w-[62%] opacity-45" style={fadeLeft(55)} />
        {!hasMap && <GroupMotif collection={group.packs[0].pack.collection} className="absolute -top-1 -right-1.5 h-[100px] w-[62%] opacity-45" style={fadeLeft(55)} />}
        <div className="relative flex flex-col gap-1">
          <h2 className="text-[17px] font-semibold tracking-[-0.02em]">
            {/* The region's first pack (its countries, or the only pack of a kind). */}
            <Link to="/topics/$packId" params={{ packId: group.packs[0].pack.id }} className="hover:underline" data-testid={`group-link-${group.id}`}>
              {groupTitle(group.id)}
            </Link>
          </h2>
          <span className="font-mono text-xs text-muted-foreground">{m.pack_items({ count })}</span>
        </div>
        {barRow && <GroupBar row={barRow} count={count} />}
      </div>
      <div className="flex flex-col gap-1.5 p-2.5">
        {rows.map((row) => (
          <PackRow key={row.pack.pack.id} row={row} mode={mode} title={localized(row.pack.pack.shortTitle ?? row.pack.pack.title)} signedIn={signedIn} />
        ))}
      </div>
    </section>
  )
}

function GroupBar({ row, count }: { row: ModeRow; count: number }) {
  const { known, due, dueOnly } = knownCounts(row)
  return (
    <div className="relative flex flex-col gap-2" data-testid="group-bar" data-known={known}>
      <div className="flex justify-between gap-2 text-xs text-muted-foreground">
        <KnownOf known={known} count={count} />
        {due > 0 && <span>{m.learn_due({ count: due })}</span>}
      </div>
      <KnownBar known={known} dueOnly={dueOnly} count={count} />
    </div>
  )
}

function PackRow({ row, mode, title, signedIn }: { row: ModeRow; mode: GameMode; title: string; signedIn: boolean }) {
  const testId = `row-${row.pack.pack.id}`
  if (!row.exerciseIds.length) {
    // Not playable in this mode: still open the pack, where its own modes can be picked.
    return (
      <Link
        to="/topics/$packId"
        params={{ packId: row.pack.pack.id }}
        className="flex h-11 items-center gap-2.5 rounded-[10px] border border-dashed px-3 text-muted-foreground transition-colors hover:border-brand-line hover:text-foreground"
        data-testid={testId}
        data-available="false"
        title={m.collection_mode_missing()}
      >
        <span className="flex-1 truncate text-sm font-medium">{title}</span>
        <span className="flex-none font-mono text-xs">{m.collection_other_modes()}</span>
      </Link>
    )
  }
  return (
    // Opens the pack with the mode's exercise and answer chosen, so difficulty and the rest can be
    // picked before starting.
    <Link
      to="/topics/$packId"
      params={{ packId: row.pack.pack.id }}
      search={{ exercise: row.exerciseIds[0], ...(mode === "type-in" || mode === "multiple-choice" ? { answer: mode } : {}) }}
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
      <span>{m.collection_bar()}</span>
    </div>
  )
}
