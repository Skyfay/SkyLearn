import { createFileRoute, Link, Navigate } from "@tanstack/react-router"
import { XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { collectionIds, collectionTitle } from "@/components/learn/labels"
import { localized } from "@/lib/content"
import { useLearnToday } from "@/lib/learning/selection"
import { distinctDue, usePackSummaries } from "@/lib/learning/stats"
import { m } from "@/paraglide/messages.js"

// "Learn now" goes straight into a round (learn/round.tsx) while cards are due. With nothing due it
// lists the topics the learner is learning (started, or switched on on the topic page), to take new
// cards there or to leave a topic out.
export const Route = createFileRoute("/_app/learn/")({
  staticData: { title: m.page_learn_title },
  component: LearnNow,
})

function LearnNow() {
  const summaries = usePackSummaries()
  const learnToday = useLearnToday()
  const packs = summaries.packs.filter(({ pack }) => learnToday.has(pack.id))
  const collections = collectionIds(summaries.index?.packs ?? [])
  const ready = summaries.ready && learnToday.ready
  if (ready && distinctDue(packs) > 0) return <Navigate to="/learn/round" replace />
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{m.page_learn_title()}</h1>
        {ready && packs.length > 0 && <p className="text-sm text-muted-foreground">{m.learn_nothing_due()}</p>}
      </div>
      {!ready && (
        <p className="text-sm text-muted-foreground" role="status">
          {m.session_loading()}
        </p>
      )}
      {(learnToday.error || summaries.progressError) && <p className="text-[13px] text-warning">{m.progress_error()}</p>}
      {ready && !packs.length && (
        <section className="relative flex flex-col items-start gap-3 overflow-hidden rounded-2xl border bg-card p-6 shadow-card" data-testid="learn-empty">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[16px_16px]" />
          <strong className="relative text-[15px] font-semibold">{m.learn_empty_title()}</strong>
          <p className="relative max-w-[520px] text-sm text-muted-foreground">{m.learn_empty_text()}</p>
          <div className="relative flex flex-wrap gap-2">
            {collections.map((collection) => (
              <Button key={collection} nativeButton={false} render={<Link to="/collections/$collectionId" params={{ collectionId: collection }} />} className="h-10 rounded-[10px] px-4 font-semibold">
                {m.learn_empty_browse({ collection: collectionTitle(collection) })}
              </Button>
            ))}
          </div>
        </section>
      )}
      {ready && packs.length > 0 && (
        <ul className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card">
          {packs.map(({ pack, levels }) => (
            <li key={pack.id} className="flex items-center gap-1 pr-2 [&:not(:last-child)]:border-b" data-testid={`learn-pack-${pack.id}`}>
              <Link to="/topics/$packId" params={{ packId: pack.id }} className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 py-3 pl-5 hover:text-brand-text">
                <span className="truncate text-[15px] font-medium">{localized(pack.title)}</span>
                <span className="flex-none font-mono text-xs text-muted-foreground">{m.learn_new({ count: levels.new })}</span>
              </Link>
              <Button
                variant="ghost"
                size="icon"
                className="size-11 text-muted-foreground"
                onClick={() => learnToday.setIncluded(pack.id, false)}
                aria-label={m.learn_remove({ pack: localized(pack.title) })}
                title={m.learn_remove({ pack: localized(pack.title) })}
                data-testid={`learn-remove-${pack.id}`}
              >
                <XIcon aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      )}
      {ready && packs.length > 0 && (
        <p className="text-[13px] text-muted-foreground">
          {m.learn_more_hint()}{" "}
          {collections.map((collection, i) => (
            <span key={collection}>
              {i > 0 && ", "}
              <Link to="/collections/$collectionId" params={{ collectionId: collection }} className="text-brand-text hover:underline">
                {collectionTitle(collection)}
              </Link>
            </span>
          ))}
        </p>
      )}
    </div>
  )
}
