import { useEffect, useRef, useState } from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { PinIcon, SearchIcon } from "lucide-react"
import { isStarted, PackList } from "@/components/learn/pack-list"
import { ProgressRing } from "@/components/learn/progress-ring"
import { CollectionMotif, fadeLeft, RegionOutline, SmallTemple } from "@/components/learn/motifs"
import { collectionIcon, collectionIds, collectionSummary, collectionTitle, groupOrder, kindIcon, kindOrder, packKind } from "@/components/learn/labels"
import { useIsMobile } from "@/hooks/use-mobile"
import { contentIndexQuery, localized } from "@/lib/content"
import { usePins, type Pins } from "@/lib/learning/pins"
import { useLearnToday } from "@/lib/learning/selection"
import { usePackSummaries, type PackSummary } from "@/lib/learning/stats"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// The topics page (design canvas, "Themen mobil 4" and "Desktop A"): a search, filter chips (all,
// started, pinned, one per collection), and with "all" the topics to continue (last learned
// first) plus a tile per collection; every filter and every search shows a list with a progress
// ring per pack. On wide screens the list is a table with the area, what is due, when the pack was
// last learned and a pin that puts it into the sidebar.

interface TopicsSearch {
  filter?: string
}

export const Route = createFileRoute("/_app/topics/")({
  staticData: { title: m.page_topics_title },
  validateSearch: (search: Record<string, unknown>): TopicsSearch => ({
    filter: typeof search.filter === "string" && /^[a-z0-9-]+$/.test(search.filter) ? search.filter : undefined,
  }),
  component: TopicsPage,
})

function TopicsPage() {
  const { filter = "all" } = Route.useSearch()
  const [query, setQuery] = useState("")
  const summaries = usePackSummaries()
  const pins = usePins()
  const learnToday = useLearnToday()
  const isMobile = useIsMobile()
  const search = useRef<HTMLInputElement>(null)
  const packs = summaries.packs
  const collections = collectionIds(summaries.index?.packs ?? [])
  const needle = query.trim().toLocaleLowerCase()

  // "/" jumps to the search, as the hint in it says.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey || target?.closest("input, textarea, select, [contenteditable='true']")) return
      event.preventDefault()
      search.current?.focus()
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  const filters: [string, string, (pack: PackSummary) => boolean][] = [
    ["all", m.topics_filter_all(), () => true],
    ["started", m.topics_filter_started(), isStarted],
    ["pinned", m.topics_filter_pinned(), (pack) => pins.has(pack.pack.id)],
    ...collections.map((id): [string, string, (pack: PackSummary) => boolean] => [id, collectionTitle(id), (pack) => pack.pack.collection === id]),
  ]
  const current = filters.find(([id]) => id === filter) ?? filters[0]

  const sorted = [...packs].sort(
    (a, b) =>
      collections.indexOf(a.pack.collection) - collections.indexOf(b.pack.collection) ||
      groupOrder(a.pack.group) - groupOrder(b.pack.group) ||
      kindOrder(packKind(a.pack)) - kindOrder(packKind(b.pack)),
  )
  const rows = sorted.filter(
    (pack) => current[2](pack) && (!needle || `${localized(pack.pack.title)} ${collectionTitle(pack.pack.collection)}`.toLocaleLowerCase().includes(needle)),
  )
  const showList = current[0] !== "all" || !!needle
  const listTitle = needle ? m.topics_all() : current[1]
  const empty = needle ? m.topics_no_match() : current[0] === "pinned" ? m.topics_none_pinned() : m.topics_none_started()
  const last = learnToday.lastLearned

  return (
    <div className="flex flex-col gap-[18px]">
      <div className="flex flex-col gap-[18px] md:flex-row md:items-end md:justify-between md:gap-6">
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] font-bold tracking-[-0.02em]">{m.page_topics_title()}</h1>
          {summaries.ready && (
            <p className="hidden text-[13px] text-muted-foreground md:block">
              {m.topics_summary({ packs: packs.length, areas: collections.length })} · {m.topics_started_count({ count: packs.filter(isStarted).length })}
            </p>
          )}
        </div>

        <label className="flex h-11 items-center gap-2.5 rounded-xl border bg-card px-3.5 text-muted-foreground focus-within:border-brand-line md:w-[340px]">
          <SearchIcon aria-hidden="true" className="size-[18px] flex-none" />
          <span className="sr-only">{m.topics_search()}</span>
          <input
            ref={search}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={m.topics_search()}
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
            data-testid="topics-search"
          />
          <kbd aria-hidden="true" className="hidden rounded-md border px-1.5 font-mono text-[11px] md:inline">
            /
          </kbd>
        </label>
      </div>

      <nav aria-label={m.topics_filter()} className="no-scrollbar -mx-[18px] flex gap-1.5 overflow-x-auto px-[18px] md:mx-0 md:flex-wrap md:px-0">
        {filters.map(([id, title, match]) => (
          <Link
            key={id}
            to="/topics"
            search={id === "all" ? {} : { filter: id }}
            replace
            aria-current={id === current[0] ? "true" : undefined}
            data-testid={`topics-filter-${id}`}
            className={cn(
              "inline-flex h-[34px] flex-none items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap",
              id === current[0] ? "border-brand-line bg-brand-soft text-foreground" : "bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {title}
            {id !== "all" && summaries.ready && <span className="font-mono text-[11px] text-muted-foreground">{packs.filter(match).length}</span>}
          </Link>
        ))}
      </nav>

      {!summaries.ready ? (
        <p className="text-sm text-muted-foreground" role="status">
          {m.session_loading()}
        </p>
      ) : showList ? (
        isMobile ? (
          <PackList title={listTitle} packs={rows} empty={empty} />
        ) : (
          <TopicTable title={listTitle} packs={rows} empty={empty} pins={pins} lastLearned={last} />
        )
      ) : (
        <>
          <ContinueStrip packs={sorted.filter(isStarted).sort((a, b) => last(b.pack.id) - last(a.pack.id) || b.due - a.due || b.percent - a.percent)} />
          <section className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[17px] font-semibold">{m.topics_all()}</h2>
              <span className="hidden text-[13px] text-muted-foreground md:inline">{m.topics_areas_hint()}</span>
            </div>
            <div className="grid grid-cols-2 gap-2.5 md:grid-cols-[repeat(auto-fill,minmax(220px,1fr))]">
              {collections.map((id) => (
                <CollectionTile key={id} id={id} packs={packs.filter((pack) => pack.pack.collection === id)} />
              ))}
            </div>
          </section>
        </>
      )}
    </div>
  )
}

const tableColumns = "grid grid-cols-[minmax(0,1fr)_150px_96px_120px_52px] items-center gap-3"

/** The list on wide screens: a row per pack with its ring, area, due cards, last session and a pin for the sidebar. */
function TopicTable({ title, packs, empty, pins, lastLearned }: { title: string; packs: PackSummary[]; empty: string; pins: Pins; lastLearned: (packId: string) => number }) {
  const now = Date.now()
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <span className="text-xs text-muted-foreground">{m.topics_count({ count: packs.length })}</span>
      </div>
      {packs.length ? (
        <div role="table" aria-label={title} className="overflow-hidden rounded-[14px] border bg-card shadow-card">
          <div role="row" className={cn(tableColumns, "border-b px-4 py-2.5 font-mono text-[11px] tracking-[0.06em] text-muted-foreground uppercase")}>
            <span role="columnheader">{m.topics_col_topic()}</span>
            <span role="columnheader">{m.topics_col_area()}</span>
            <span role="columnheader">{m.topics_col_due()}</span>
            <span role="columnheader">{m.topics_col_last()}</span>
            <span role="columnheader" className="text-center">
              {m.topics_col_pin()}
            </span>
          </div>
          {packs.map((pack) => {
            const packTitle = localized(pack.pack.title)
            const AreaIcon = kindIcon(packKind(pack.pack), pack.pack.collection)
            const pinned = pins.has(pack.pack.id)
            const last = lastLearned(pack.pack.id)
            return (
              <div key={pack.pack.id} role="row" className={cn(tableColumns, "relative border-b px-4 py-2.5 last:border-b-0 hover:bg-secondary/60")} data-testid={`pack-row-${pack.pack.id}`}>
                <span role="cell" className="flex min-w-0 items-center gap-3">
                  <ProgressRing percent={pack.percent} />
                  <Link
                    to="/topics/$packId"
                    params={{ packId: pack.pack.id }}
                    className="flex min-w-0 flex-col gap-0.5 after:absolute after:inset-0 after:content-['']"
                  >
                    <span className="truncate text-[15px] font-medium">{packTitle}</span>
                    <span className="truncate text-xs text-muted-foreground">{m.pack_items({ count: pack.keys.length })}</span>
                  </Link>
                </span>
                <span role="cell" className="flex min-w-0 items-center gap-2 text-[13px] text-muted-foreground">
                  <AreaIcon aria-hidden="true" className="size-4 flex-none" />
                  <span className="truncate">{collectionTitle(pack.pack.collection)}</span>
                </span>
                <span role="cell" className={cn("font-mono text-[13px]", pack.due ? "text-foreground" : "text-muted-foreground")}>
                  {pack.due ? m.learn_due({ count: pack.due }) : "–"}
                </span>
                <span role="cell" className="text-[13px] text-muted-foreground">
                  {last ? daysAgo(last, now) : m.topics_never()}
                </span>
                <span role="cell" className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => pins.setPinned(pack.pack.id, !pinned)}
                    aria-pressed={pinned}
                    aria-label={pinned ? m.topics_unpin({ topic: packTitle }) : m.topics_pin({ topic: packTitle })}
                    title={pinned ? m.topics_unpin({ topic: packTitle }) : m.topics_pin({ topic: packTitle })}
                    className={cn(
                      "relative z-10 inline-flex size-9 cursor-pointer items-center justify-center rounded-[9px] border",
                      pinned ? "border-brand-line bg-brand-soft text-brand-text" : "border-transparent text-muted-foreground hover:border-border hover:text-foreground",
                    )}
                    data-testid={`pin-${pack.pack.id}`}
                  >
                    <PinIcon aria-hidden="true" className={cn("size-4", pinned && "fill-current")} />
                  </button>
                </span>
              </div>
            )
          })}
        </div>
      ) : (
        <p className="rounded-[14px] border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  )
}

/** "today", "yesterday", "3 days ago": calendar days on this device. */
function daysAgo(time: number, now: number): string {
  const day = (ms: number) => {
    const date = new Date(ms)
    return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000
  }
  return new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" }).format(day(time) - day(now), "day")
}

function ContinueStrip({ packs }: { packs: PackSummary[] }) {
  const { data: index } = useQuery(contentIndexQuery)
  if (!packs.length) return null
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[17px] font-semibold">{m.topics_continue()}</h2>
        <span className="text-[13px] text-muted-foreground">
          <span className="hidden md:inline">{m.topics_continue_hint()} · </span>
          {m.topics_count({ count: packs.length })}
        </span>
      </div>
      <div className="no-scrollbar -mx-[18px] flex gap-2.5 overflow-x-auto px-[18px] pb-1 md:mx-0 md:px-0">
        {packs.map((pack) => (
          <Link
            key={pack.pack.id}
            to="/topics/$packId"
            params={{ packId: pack.pack.id }}
            className="relative flex h-[150px] w-[220px] flex-none flex-col justify-between overflow-hidden rounded-[14px] border bg-card p-3.5 shadow-card transition-colors hover:border-brand-line"
            data-testid={`continue-${pack.pack.id}`}
          >
            <PackPicture pack={pack} hasMap={!!index?.maps?.[pack.pack.group]} />
            <span className="relative flex flex-col gap-0.5">
              <span className="truncate text-[15px] font-semibold">{localized(pack.pack.title)}</span>
              <span className="text-xs text-muted-foreground">{pack.due ? m.learn_due({ count: pack.due }) : collectionTitle(pack.pack.collection)}</span>
            </span>
            <span className="relative flex items-center gap-2">
              <span className="h-[5px] flex-1 overflow-hidden rounded-full bg-secondary">
                <span className="block h-full rounded-full bg-level-mastered" style={{ width: `${pack.percent}%` }} />
              </span>
              <span className="font-mono text-xs">{pack.percent ? `${pack.percent}%` : "–"}</span>
            </span>
          </Link>
        ))}
      </div>
    </section>
  )
}

/** Behind a continue card: the region's outline, the temple for mythology, else the collection's motif, smaller. */
function PackPicture({ pack, hasMap }: { pack: PackSummary; hasMap: boolean }) {
  if (hasMap) return <RegionOutline id={pack.pack.group} strokeWidth={1.3} className="absolute top-1.5 -right-2 h-[110px] w-[70%]" style={fadeLeft(50)} />
  if (pack.pack.collection === "mythology") return <SmallTemple />
  return <CollectionMotif id={pack.pack.collection} className="origin-top-right scale-[0.6] opacity-80" />
}

function CollectionTile({ id, packs }: { id: string; packs: PackSummary[] }) {
  const Icon = collectionIcon(id)
  const started = packs.filter(isStarted).length
  const groups = new Set(packs.map((pack) => pack.pack.group)).size
  return (
    <Link
      to="/collections/$collectionId"
      params={{ collectionId: id }}
      className="relative flex h-[178px] flex-col justify-between overflow-hidden rounded-2xl border bg-card p-4 shadow-card transition-colors hover:border-brand-line md:h-[210px] md:p-[18px]"
      data-testid={`collection-tile-${id}`}
    >
      {/* On phones the motif shrinks towards the top right and fades out to the bottom left. */}
      <CollectionMotif
        id={id}
        className="max-md:origin-top-right max-md:scale-[0.6] max-md:opacity-80 max-md:[mask-image:linear-gradient(to_bottom_left,black_35%,transparent_80%)]"
      />
      <span
        className={cn(
          "relative inline-flex size-10 items-center justify-center rounded-[10px] border",
          started ? "border-brand-line bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground",
        )}
      >
        <Icon aria-hidden="true" className="size-[18px]" />
      </span>
      <span className="relative flex flex-col gap-[3px]">
        <span className="text-base font-semibold md:text-lg">{collectionTitle(id)}</span>
        <span className="max-w-[150px] text-xs text-muted-foreground md:max-w-[220px] md:text-[13px]">{collectionSummary(id, groups, packs.length)}</span>
        {started > 0 && <span className="mt-1 text-xs text-brand-text">{m.topics_started_count({ count: started })}</span>}
      </span>
    </Link>
  )
}
