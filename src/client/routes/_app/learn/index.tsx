import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { XIcon } from "lucide-react"
import { isDue, type CardState } from "@shared/learning/fsrs"
import { Button } from "@/components/ui/button"
import { collectionTitle, exerciseTitle } from "@/components/learn/labels"
import { contentIndexQuery, localized, packFileQuery, type ContentIndexFile, type ContentPack } from "@/lib/content"
import { useCardStates } from "@/lib/learning/progress"
import { useLearnToday } from "@/lib/learning/selection"
import { m } from "@/paraglide/messages.js"

// "Learn today": every exercise of the packs the learner is learning (started, or added on the
// pack page) with what is due and what is new. Everything else stays in the collections.
export const Route = createFileRoute("/_app/learn/")({
  staticData: { title: m.page_learn_title },
  component: LearnToday,
})

function LearnToday() {
  const index = useQuery(contentIndexQuery)
  const learnToday = useLearnToday()
  const packs = index.data?.packs.filter((pack) => learnToday.has(pack.id)) ?? []
  const collections = [...new Set(index.data?.packs.map((pack) => pack.collection))]
  const ready = !!index.data && learnToday.ready
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{m.page_learn_title()}</h1>
        <p className="text-sm text-muted-foreground">{m.learn_lead()}</p>
      </div>
      {index.isError && <p className="text-sm text-destructive">{m.content_error()}</p>}
      {learnToday.error && <p className="text-[13px] text-warning">{m.progress_error()}</p>}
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
      {index.data && packs.map((pack) => <PackRows key={pack.id} index={index.data} pack={pack} onRemove={() => learnToday.setIncluded(pack.id, false)} />)}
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

function PackRows({ index, pack, onRemove }: { index: ContentIndexFile; pack: ContentPack; onRemove: () => void }) {
  const file = useQuery(packFileQuery(pack.file))
  const states = useCardStates(pack.dataset, (id) => index.packs.find((p) => p.id === id)?.dataset)
  const keys = file.data?.items ?? []
  const now = Date.now()
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card" data-testid={`learn-pack-${pack.id}`}>
      <header className="flex items-center justify-between gap-3 border-b py-2.5 pr-3 pl-5">
        <Link to="/topics/$packId" params={{ packId: pack.id }} className="text-[15px] font-semibold hover:underline">
          {localized(pack.title)}
        </Link>
        <span className="flex items-center gap-2 text-xs text-muted-foreground">
          {collectionTitle(pack.collection)}
          <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label={m.learn_remove({ pack: localized(pack.title) })} title={m.learn_remove({ pack: localized(pack.title) })} data-testid={`learn-remove-${pack.id}`}>
            <XIcon aria-hidden="true" />
          </Button>
        </span>
      </header>
      {pack.exercises.map((exercise) => {
        const cards = states.cards.get(exercise.id) ?? new Map<string, CardState>()
        const due = keys.filter((key) => isDue(cards.get(key), now)).length
        const fresh = keys.filter((key) => (cards.get(key)?.state ?? 0) === 0).length
        return (
          <div key={exercise.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 [&:not(:last-child)]:border-b" data-testid={`learn-${pack.id}-${exercise.id}`}>
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-medium">{exerciseTitle(exercise.id)}</span>
              <span className="font-mono text-xs text-muted-foreground">
                {states.ready && file.data ? `${m.learn_due({ count: due })} · ${m.learn_new({ count: fresh })}` : "…"}
              </span>
            </div>
            <div className="flex gap-2">
              <Button
                nativeButton={false}
                variant="outline"
                render={<Link to="/learn/$packId" params={{ packId: pack.id }} search={{ exercise: exercise.id, mode: "practice" }} />}
                className="h-9 rounded-[9px] bg-transparent px-3.5"
              >
                {m.learn_practice()}
              </Button>
              <Button nativeButton={false} render={<Link to="/learn/$packId" params={{ packId: pack.id }} search={{ exercise: exercise.id }} />} className="h-9 rounded-[9px] px-3.5 font-semibold">
                {m.learn_start()}
              </Button>
            </div>
          </div>
        )
      })}
    </section>
  )
}
