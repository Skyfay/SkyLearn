import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { isDue, type CardState } from "@shared/learning/fsrs"
import { Button } from "@/components/ui/button"
import { collectionTitle, exerciseTitle } from "@/components/learn/labels"
import { contentIndexQuery, localized, packFileQuery, type ContentIndexFile, type ContentPack } from "@/lib/content"
import { useCardStates } from "@/lib/learning/progress"
import { m } from "@/paraglide/messages.js"

// "Learn today": every exercise of every topic with what is due and what is new.
export const Route = createFileRoute("/_app/learn/")({
  staticData: { title: m.page_learn_title },
  component: LearnToday,
})

function LearnToday() {
  const index = useQuery(contentIndexQuery)
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{m.page_learn_title()}</h1>
        <p className="text-sm text-muted-foreground">{m.learn_lead()}</p>
      </div>
      {index.isError && <p className="text-sm text-destructive">{m.content_error()}</p>}
      {index.data?.packs.map((pack) => <PackRows key={pack.id} index={index.data} pack={pack} />)}
    </div>
  )
}

function PackRows({ index, pack }: { index: ContentIndexFile; pack: ContentPack }) {
  const file = useQuery(packFileQuery(pack.file))
  const states = useCardStates(pack.dataset, (id) => index.packs.find((p) => p.id === id)?.dataset)
  const keys = file.data?.items ?? []
  const now = Date.now()
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card">
      <header className="flex items-baseline justify-between gap-3 border-b px-5 py-3.5">
        <Link to="/topics/$packId" params={{ packId: pack.id }} className="text-[15px] font-semibold hover:underline">
          {localized(pack.title)}
        </Link>
        <span className="text-xs text-muted-foreground">{collectionTitle(pack.collection)}</span>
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
