import { useState } from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { SearchIcon } from "lucide-react"
import { isStarted, PackList } from "@/components/learn/pack-list"
import { CollectionMotif, fadeLeft, RegionOutline, SmallTemple } from "@/components/learn/motifs"
import { collectionIcon, collectionSummary, collectionTitle, groupOrder, kindOrder, packKind } from "@/components/learn/labels"
import { contentIndexQuery, localized } from "@/lib/content"
import { usePackSummaries, type PackSummary } from "@/lib/learning/stats"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// The topics page of the phone layout (design canvas, "Themen mobil 4"): a search, filter chips
// (all, started, one per collection), and with "all" the topics to continue plus a tile per
// collection; every filter and every search shows a list with a progress ring per pack. Wide
// screens reach the same through the sidebar, but the page works there too.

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
  const packs = summaries.packs
  const collections = [...new Set((summaries.index?.packs ?? []).map((pack) => pack.collection))]
  const needle = query.trim().toLocaleLowerCase()

  const chips: [string, string][] = [["all", m.topics_filter_all()], ["started", m.topics_filter_started()], ...collections.map((id): [string, string] => [id, collectionTitle(id)])]
  const current = chips.some(([id]) => id === filter) ? filter : "all"

  const sorted = [...packs].sort(
    (a, b) =>
      collections.indexOf(a.pack.collection) - collections.indexOf(b.pack.collection) ||
      groupOrder(a.pack.group) - groupOrder(b.pack.group) ||
      kindOrder(packKind(a.pack)) - kindOrder(packKind(b.pack)),
  )
  const rows = sorted.filter(
    (pack) =>
      (current === "all" || (current === "started" ? isStarted(pack) : pack.pack.collection === current)) &&
      (!needle || `${localized(pack.pack.title)} ${collectionTitle(pack.pack.collection)}`.toLocaleLowerCase().includes(needle)),
  )
  const showList = current !== "all" || !!needle

  return (
    <div className="flex flex-col gap-[18px]">
      <h1 className="text-[28px] font-bold tracking-[-0.02em]">{m.page_topics_title()}</h1>

      <label className="flex h-11 items-center gap-2.5 rounded-xl border bg-card px-3.5 text-muted-foreground focus-within:border-brand-line">
        <SearchIcon aria-hidden="true" className="size-[18px] flex-none" />
        <span className="sr-only">{m.topics_search()}</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={m.topics_search()}
          className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
          data-testid="topics-search"
        />
      </label>

      <nav aria-label={m.topics_filter()} className="no-scrollbar -mx-[18px] flex gap-1.5 overflow-x-auto px-[18px] md:mx-0 md:px-0">
        {chips.map(([id, title]) => (
          <Link
            key={id}
            to="/topics"
            search={id === "all" ? {} : { filter: id }}
            replace
            aria-current={id === current ? "true" : undefined}
            data-testid={`topics-filter-${id}`}
            className={cn(
              "inline-flex h-[34px] flex-none items-center rounded-full border px-3.5 text-[13px] font-medium whitespace-nowrap",
              id === current ? "border-brand-line bg-brand-soft text-foreground" : "bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {title}
          </Link>
        ))}
      </nav>

      {!summaries.ready ? (
        <p className="text-sm text-muted-foreground" role="status">
          {m.session_loading()}
        </p>
      ) : showList ? (
        <PackList title={needle ? m.topics_all() : (chips.find(([id]) => id === current)?.[1] ?? "")} packs={rows} empty={needle ? m.topics_no_match() : m.topics_none_started()} />
      ) : (
        <>
          <ContinueStrip packs={sorted.filter(isStarted).sort((a, b) => b.due - a.due || b.percent - a.percent)} />
          <section className="flex flex-col gap-2.5">
            <h2 className="text-[17px] font-semibold">{m.topics_all()}</h2>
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

function ContinueStrip({ packs }: { packs: PackSummary[] }) {
  const { data: index } = useQuery(contentIndexQuery)
  if (!packs.length) return null
  return (
    <section className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[17px] font-semibold">{m.topics_continue()}</h2>
        <span className="text-[13px] text-muted-foreground">{m.topics_count({ count: packs.length })}</span>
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
