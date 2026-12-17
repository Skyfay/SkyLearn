import { Link, useNavigate } from "@tanstack/react-router"
import { ChevronDownIcon, ChevronLeftIcon } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Gem, gemName } from "@/components/awards/gem"
import { KnownBar, knownCounts, KnownOf } from "@/components/learn/known-bar"
import { collectionTitle, groupOrder, groupTitle, kindIcon, kindOrder, packKind } from "@/components/learn/labels"
import { localized, type ContentPack } from "@/lib/content"
import { modeRow, type GameMode, type ModeRow } from "@/lib/learning/collections"
import type { LearnerStats, Summaries } from "@/lib/learning/stats"
import { m } from "@/paraglide/messages.js"

// A collection on phones (design canvas, "Themen mobil 4"): a selector for the kind of exercise
// (countries, flags, capitals, ... as many as the collection has) and under it a row per pack of
// that kind, as calm cards: how many items are known in the collection's first game mode, a thin
// bar, the items due and the best gem. The choice lives in ?kind= like the sidebar's entries.

interface Kind {
  id: string
  title: string
  packs: ContentPack[]
}

export function CollectionMobile(props: {
  collectionId: string
  kind: string | undefined
  summaries: Summaries
  mode: GameMode
  bests: LearnerStats["bests"] | undefined
  signedIn: boolean
}) {
  const { collectionId, kind, summaries } = props
  const navigate = useNavigate()
  const own = summaries.index?.packs.filter((pack) => pack.collection === collectionId) ?? []
  const kinds: Kind[] = [...new Set(own.map(packKind))]
    .sort((a, b) => kindOrder(a) - kindOrder(b) || a.localeCompare(b))
    .map((id) => {
      const packs = own.filter((pack) => packKind(pack) === id)
      return { id, title: localized(packs[0].shortTitle ?? packs[0].title), packs }
    })
  const current = kinds.find((entry) => entry.id === kind) ?? kinds[0]
  const rows = summaries.packs
    .filter((pack) => pack.pack.collection === collectionId && packKind(pack.pack) === current?.id)
    .sort((a, b) => groupOrder(a.pack.group) - groupOrder(b.pack.group) || a.pack.group.localeCompare(b.pack.group))
  const groups = new Set(rows.map((pack) => pack.pack.group)).size
  const pick = (id: string) =>
    void navigate({ to: "/collections/$collectionId", params: { collectionId }, search: { kind: id === kinds[0]?.id ? undefined : id }, replace: true })

  return (
    <div className="flex flex-col gap-[18px]">
      <div className="flex items-center gap-1">
        <Link to="/topics" aria-label={m.page_topics_title()} className="-ml-2 inline-flex size-11 items-center justify-center rounded-[10px] text-foreground hover:bg-secondary">
          <ChevronLeftIcon aria-hidden="true" className="size-5" />
        </Link>
        <h1 className="text-lg font-semibold tracking-[-0.02em]">{collectionTitle(collectionId)}</h1>
      </div>

      {current && kinds.length > 1 && <KindSelect kinds={kinds} current={current} collectionId={collectionId} onPick={pick} />}

      {!summaries.ready ? (
        <p className="text-sm text-muted-foreground" role="status">
          {m.session_loading()}
        </p>
      ) : (
        current && (
          <section className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between px-1">
              <h2 className="text-[15px] font-semibold">{groups > 1 ? m.collection_by_region({ kind: current.title }) : current.title}</h2>
              <span className="text-xs text-muted-foreground">{m.topics_count({ count: rows.length })}</span>
            </div>
            {rows.map((pack) => (
              <GroupRow
                key={pack.pack.id}
                row={modeRow(pack, props.mode, props.bests)}
                title={groups > 1 ? groupTitle(pack.pack.group) : localized(pack.pack.title)}
                signedIn={props.signedIn}
              />
            ))}
          </section>
        )
      )}
    </div>
  )
}

/** A pack as a calm card: title, "7 of 13 known", the items due, its share, the best gem and a thin bar. */
function GroupRow({ row, title, signedIn }: { row: ModeRow; title: string; signedIn: boolean }) {
  const count = row.pack.keys.length
  const { known, due, dueOnly } = knownCounts(row)
  return (
    <Link
      to="/topics/$packId"
      params={{ packId: row.pack.pack.id }}
      className="flex flex-col gap-2.5 rounded-[14px] border bg-card p-3.5 shadow-card transition-colors hover:border-brand-line"
      data-testid={`pack-row-${row.pack.pack.id}`}
    >
      <span className="flex items-center gap-3">
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="truncate text-[15px] font-semibold">{title}</span>
          <KnownOf known={known} count={count} className="text-xs text-muted-foreground" />
        </span>
        <span className="flex flex-none items-center gap-2">
          {due > 0 && <span className="rounded-full bg-brand-soft px-2 py-px text-[11px] whitespace-nowrap text-brand-text">{m.learn_due({ count: due })}</span>}
          <span className="font-mono text-xs">{row.percent}%</span>
          {signedIn && <Gem tier={row.gem} size={24} label={`${m.gem_shelf()}: ${gemName(row.gem)}`} />}
        </span>
      </span>
      <KnownBar known={known} dueOnly={dueOnly} count={count} className="h-[3px]" />
    </Link>
  )
}

function KindSelect({ kinds, current, collectionId, onPick }: { kinds: Kind[]; current: Kind; collectionId: string; onPick: (id: string) => void }) {
  const Icon = kindIcon(current.id, collectionId)
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className="flex h-[52px] w-full cursor-pointer items-center gap-3 rounded-[14px] border bg-card px-3.5 text-left shadow-card data-popup-open:border-brand-line [&[data-popup-open]_.chevron]:rotate-180"
        data-testid="kind-select"
      >
        <span className="inline-flex size-8 flex-none items-center justify-center rounded-[9px] border border-brand-line bg-brand-soft text-brand-text">
          <Icon aria-hidden="true" className="size-[17px]" />
        </span>
        <span className="flex min-w-0 flex-1 flex-col gap-px">
          <span className="font-mono text-[11px] tracking-[0.04em] text-muted-foreground uppercase">{m.collection_kind()}</span>
          <span className="truncate text-[15px] font-semibold">{current.title}</span>
        </span>
        <ChevronDownIcon aria-hidden="true" className="chevron size-[18px] text-muted-foreground transition-transform" />
      </DropdownMenuTrigger>
      <DropdownMenuContent className="rounded-[14px] p-1.5">
        <DropdownMenuRadioGroup value={current.id} onValueChange={(value) => onPick(value as string)}>
          {kinds.map((kind) => {
            const KindIcon = kindIcon(kind.id, collectionId)
            const on = kind.id === current.id
            return (
              <DropdownMenuRadioItem key={kind.id} value={kind.id} closeOnClick className="min-h-12 gap-3 rounded-[10px] px-2.5 py-2" data-testid={`kind-${kind.id}`}>
                <span className={"inline-flex size-[30px] flex-none items-center justify-center rounded-lg bg-secondary " + (on ? "text-brand-text" : "text-muted-foreground")}>
                  <KindIcon aria-hidden="true" className="size-[17px]" />
                </span>
                <span className="flex flex-col gap-px">
                  <span className="text-sm font-medium">{kind.title}</span>
                  <span className="text-xs text-muted-foreground">{m.collection_summary_packs({ packs: kind.packs.length })}</span>
                </span>
              </DropdownMenuRadioItem>
            )
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
