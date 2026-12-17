import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { fadeLeft, GroupMotif, hasGroupMotif, RegionOutline } from "@/components/learn/motifs"
import { ProgressRing } from "@/components/learn/progress-ring"
import { collectionTitle, kindIcon, packKind } from "@/components/learn/labels"
import { contentIndexQuery, localized } from "@/lib/content"
import type { PackSummary } from "@/lib/learning/stats"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

/** A pack counts as started once one of its cards is no longer new. */
export const isStarted = (pack: PackSummary) => pack.levels.new < pack.cards

/** A card with one row per pack: icon (or the region outline or collection motif), title, items and due cards, and the progress ring. */
export function PackList({ title, packs, empty, subtitle }: { title: string; packs: PackSummary[]; empty: string; subtitle?: (pack: PackSummary) => string }) {
  const { data: index } = useQuery(contentIndexQuery)
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between px-1">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        <span className="text-xs text-muted-foreground">{m.topics_count({ count: packs.length })}</span>
      </div>
      {packs.length ? (
        <div className="overflow-hidden rounded-[14px] border bg-card shadow-card">
          {packs.map((pack) => {
            const Icon = kindIcon(packKind(pack.pack), pack.pack.collection)
            const started = isStarted(pack)
            // A region with a map shows its outline behind the row instead of the icon, the other
            // collections their motif.
            const outline = !!index?.maps?.[pack.pack.group]
            const picture = outline || hasGroupMotif(pack.pack.collection)
            return (
              <Link
                key={pack.pack.id}
                to="/topics/$packId"
                params={{ packId: pack.pack.id }}
                className={cn("relative flex items-center gap-3 overflow-hidden border-b px-3.5 last:border-b-0 hover:bg-secondary/60", picture ? "min-h-[72px] py-2" : "py-3")}
                data-testid={`pack-row-${pack.pack.id}`}
              >
                {outline ? (
                  <RegionOutline id={pack.pack.group} strokeWidth={1.4} className="absolute top-1 right-[50px] h-[64px] w-[150px]" style={fadeLeft(50)} />
                ) : picture ? (
                  <GroupMotif collection={pack.pack.collection} className="absolute top-1 right-[50px] h-[64px] w-[150px]" style={fadeLeft(50)} />
                ) : (
                  <span
                    className={cn(
                      "inline-flex size-9 flex-none items-center justify-center rounded-[10px] border",
                      started ? "border-brand-line bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground",
                    )}
                  >
                    <Icon aria-hidden="true" className="size-[17px]" />
                  </span>
                )}
                <span className="relative flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[15px] font-medium">{localized(pack.pack.title)}</span>
                  <span className="truncate text-xs text-muted-foreground">{subtitle ? subtitle(pack) : packSubtitle(pack)}</span>
                </span>
                <ProgressRing percent={pack.percent} className="relative" />
              </Link>
            )
          })}
        </div>
      ) : (
        <p className="rounded-[14px] border border-dashed px-4 py-6 text-center text-sm text-muted-foreground">{empty}</p>
      )}
    </section>
  )
}

/** "Geography · 46 entries · 12 due". */
function packSubtitle(pack: PackSummary): string {
  return [collectionTitle(pack.pack.collection), m.pack_items({ count: pack.keys.length }), pack.due > 0 && m.learn_due({ count: pack.due })].filter(Boolean).join(" · ")
}
