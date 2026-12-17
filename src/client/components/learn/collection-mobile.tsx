import { Link, useNavigate } from "@tanstack/react-router"
import { ChevronDownIcon, ChevronLeftIcon } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { PackList } from "@/components/learn/pack-list"
import { collectionTitle, groupOrder, groupTitle, kindIcon, kindOrder, packKind } from "@/components/learn/labels"
import { localized, type ContentPack } from "@/lib/content"
import type { Summaries } from "@/lib/learning/stats"
import { m } from "@/paraglide/messages.js"

// A collection on phones (design canvas, "Themen mobil 4"): a selector for the kind of exercise
// (countries, flags, capitals, ... as many as the collection has) and under it a row per pack of
// that kind with its progress ring. The choice lives in ?kind= like the sidebar's entries.

interface Kind {
  id: string
  title: string
  packs: ContentPack[]
}

export function CollectionMobile({ collectionId, kind, summaries }: { collectionId: string; kind: string | undefined; summaries: Summaries }) {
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
          <PackList
            title={groups > 1 ? m.collection_by_region({ kind: current.title }) : current.title}
            packs={rows}
            empty={m.session_not_found()}
            subtitle={(pack) => [groups > 1 ? groupTitle(pack.pack.group) : null, m.pack_items({ count: pack.keys.length }), pack.due > 0 && m.learn_due({ count: pack.due })].filter(Boolean).join(" · ")}
          />
        )
      )}
    </div>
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
