import { Link } from "@tanstack/react-router"
import { ProgressRing } from "@/components/learn/progress-ring"
import { collectionTitle, kindIcon, packKind } from "@/components/learn/labels"
import { localized } from "@/lib/content"
import type { PackSummary } from "@/lib/learning/stats"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

/** A pack counts as started once one of its cards is no longer new. */
export const isStarted = (pack: PackSummary) => pack.levels.new < pack.cards

/** A card with one row per pack: icon, title, items and due cards, and the progress ring. */
export function PackList({ title, packs, empty, subtitle }: { title: string; packs: PackSummary[]; empty: string; subtitle?: (pack: PackSummary) => string }) {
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
            return (
              <Link
                key={pack.pack.id}
                to="/topics/$packId"
                params={{ packId: pack.pack.id }}
                className="flex items-center gap-3 border-b px-3.5 py-3 last:border-b-0 hover:bg-secondary/60"
                data-testid={`pack-row-${pack.pack.id}`}
              >
                <span
                  className={cn(
                    "inline-flex size-9 flex-none items-center justify-center rounded-[10px] border",
                    started ? "border-brand-line bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground",
                  )}
                >
                  <Icon aria-hidden="true" className="size-[17px]" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="truncate text-[15px] font-medium">{localized(pack.pack.title)}</span>
                  <span className="truncate text-xs text-muted-foreground">{subtitle ? subtitle(pack) : packSubtitle(pack)}</span>
                </span>
                <ProgressRing percent={pack.percent} />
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
