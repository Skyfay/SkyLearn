import { useEffect, useRef, useState } from "react"
import { createFileRoute, Link, Navigate } from "@tanstack/react-router"
import { ArrowRightIcon, CheckIcon } from "lucide-react"
import type { CardState } from "@shared/learning/fsrs"
import { ROUND_SIZE } from "@shared/learning/round"
import { cardId } from "@shared/learning/selection"
import { GuestSave, LearningSession, SessionFrame, type SaveStatus } from "@/components/learn/session"
import { Button } from "@/components/ui/button"
import { useCollapsedSidebar } from "@/components/layout/use-collapsed-sidebar"
import { usePack } from "@/lib/content"
import { flushOutbox } from "@/lib/learning/outbox"
import { usePackSettings } from "@/lib/learning/pack-settings"
import { buildRound, dueGroups, type RoundRun } from "@/lib/learning/round"
import { useLearnToday } from "@/lib/learning/selection"
import { usePackSummaries, type PackSummary } from "@/lib/learning/stats"
import { m } from "@/paraglide/messages.js"

// "Learn now": a round of due cards from every topic the learner is learning. Each exercise is
// played as a session of its own (src/shared/learning/round.ts), shown as one round with one
// summary. ?packs=a,b keeps the round to these packs (a collection's button).
export const Route = createFileRoute("/_app/learn/round")({
  staticData: { title: m.page_learn_title, immersive: true },
  validateSearch: (search: Record<string, unknown>): { packs?: string } => ({
    packs: typeof search.packs === "string" && /^[a-z0-9-]+(,[a-z0-9-]+)*$/.test(search.packs) ? search.packs : undefined,
  }),
  component: RoundPage,
})

interface Played {
  /** Cards asked, and those known at the first try. */
  asked: Set<string>
  known: Set<string>
}

interface Round {
  /** Changes with every round, so its first session starts afresh. */
  id: number
  runs: RoundRun[]
  startedAt: number
}

function RoundPage() {
  const search = Route.useSearch()
  const summaries = usePackSummaries()
  const learnToday = useLearnToday()
  const settings = usePackSettings()
  useCollapsedSidebar()
  // The round is planned once: what it stores on the way must not change it.
  const [round, setRound] = useState<Round | null>(null)
  const [at, setAt] = useState(0)
  const [done, setDone] = useState(0)
  const [quit, setQuit] = useState(false)
  const played = useRef<Played>({ asked: new Set(), known: new Set() })
  // Cards answered on this page: newer than what the server's progress may still say.
  const latest = useRef(new Map<string, CardState>())

  const only = search.packs?.split(",")
  const ready = summaries.ready && learnToday.ready && settings.ready
  const packs: PackSummary[] = summaries.packs
    .filter(({ pack }) => (only ? only.includes(pack.id) : learnToday.has(pack.id)))
    .sort((a, b) => learnToday.lastLearned(b.pack.id) - learnToday.lastLearned(a.pack.id))

  const start = () => {
    const now = Date.now()
    played.current = { asked: new Set(), known: new Set() }
    setRound((before) => ({ id: (before?.id ?? 0) + 1, runs: buildRound(packs, settings.of, now, latest.current), startedAt: now }))
    setAt(0)
    setDone(0)
    setQuit(false)
  }
  useEffect(() => {
    if (ready && !round) start()
    // Once, as soon as everything is loaded.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, round])

  if (!round) {
    return (
      <SessionFrame>
        <p className="py-16 text-sm text-muted-foreground" role="status">
          {m.session_loading()}
        </p>
      </SessionFrame>
    )
  }
  if (!round.runs.length) return <Navigate to="/learn" replace />

  const run = round.runs[at]
  if (!run || quit) {
    const left = dueGroups(packs, Date.now(), latest.current).reduce((sum, group) => sum + group.cards.length, 0)
    return <RoundSummary known={played.current.known.size} asked={played.current.asked.size} left={left} complete={!quit} userId={summaries.userId} onNext={start} />
  }
  return (
    <RunSession
      key={`${round.id}:${at}`}
      run={run}
      userId={summaries.userId}
      before={done}
      after={round.runs.slice(at + 1).reduce((sum, { keys }) => sum + keys.length, 0)}
      startedAt={round.startedAt}
      sched={summaries.sched!}
      onDone={(result) => {
        for (const { itemKey, correct } of result.answers) {
          const id = cardId(run.datasetId, run.exerciseId, itemKey)
          if (correct && !played.current.asked.has(id)) played.current.known.add(id)
          played.current.asked.add(id)
          const card = result.cards.get(itemKey)
          if (card) latest.current.set(id, card)
        }
        setDone((count) => count + result.done)
        if (result.quit) setQuit(true)
        else setAt((index) => index + 1)
      }}
    />
  )
}

function RunSession(props: {
  run: RoundRun
  userId: string | undefined
  before: number
  after: number
  startedAt: number
  sched: NonNullable<ReturnType<typeof usePackSummaries>["sched"]>
  onDone: NonNullable<React.ComponentProps<typeof LearningSession>["round"]>["onDone"]
}) {
  const { run } = props
  const pack = usePack(run.packId)
  const exercise = pack.data?.pack.exercises.find(({ id }) => id === run.exerciseId)
  if (!pack.data || !exercise) {
    return (
      <SessionFrame>
        <p className="py-16 text-sm text-muted-foreground" role={pack.isLoading ? "status" : "alert"}>
          {pack.isLoading ? m.session_loading() : m.progress_error()}
        </p>
      </SessionFrame>
    )
  }
  return (
    <LearningSession
      pack={pack.data}
      exercise={exercise}
      mode="learn"
      preference={run.preference}
      difficulty={run.difficulty}
      cards={run.cards}
      sched={props.sched}
      userId={props.userId}
      random={Math.random}
      round={{ dueKeys: run.keys, before: props.before, after: props.after, startedAt: props.startedAt, onDone: props.onDone }}
      onRestart={() => {}}
    />
  )
}

function RoundSummary(props: { known: number; asked: number; left: number; complete: boolean; userId: string | undefined; onNext: () => void }) {
  const { known, asked, left, userId } = props
  const [status, setStatus] = useState<SaveStatus>("saving")
  useEffect(() => {
    let live = true
    if (userId) void flushOutbox(userId).then((result) => live && setStatus(result))
    return () => {
      live = false
    }
  }, [userId])
  if (!asked) return <Navigate to="/dashboard" replace />
  const missed = asked - known
  return (
    <SessionFrame>
      <section className="flex w-full max-w-[480px] flex-1 flex-col gap-5 pt-10 md:flex-none md:rounded-[20px] md:border md:bg-card md:p-7 md:shadow-card" data-testid="round-summary">
        <span className="inline-flex size-[72px] items-center justify-center self-center rounded-full bg-success-soft text-success">
          <CheckIcon aria-hidden="true" className="size-[34px]" />
        </span>
        <div className="flex flex-col gap-1.5 text-center">
          <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{props.complete ? m.round_done() : m.round_ended()}</h1>
          <p className="text-base text-muted-foreground" data-testid="round-known">
            {m.round_known({ known, count: asked })}
          </p>
        </div>
        <div className="flex flex-col gap-3 rounded-2xl border bg-card p-[18px] shadow-card md:bg-background md:shadow-none">
          <div className="flex justify-between gap-3 text-[15px]">
            <span className="font-semibold">{m.round_today()}</span>
            <span className="text-muted-foreground" data-testid="round-left" data-left={left}>
              {left ? m.round_left({ count: left }) : m.round_left_none()}
            </span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full bg-primary" style={{ width: `${(asked / (asked + left)) * 100}%` }} />
          </div>
          {missed > 0 && <span className="text-[13px] text-muted-foreground">{m.round_missed({ count: missed })}</span>}
          {userId && status !== "done" && status !== "nothing" && (
            <span className="text-[13px] text-muted-foreground" role="status">
              {status === "offline" ? m.summary_offline() : status === "unauthorized" ? m.summary_signin() : m.summary_saving()}
            </span>
          )}
        </div>
        <div className="flex flex-col gap-2.5">
          {left > 0 && (
            <Button className="h-[52px] gap-2.5 rounded-xl text-base font-semibold" onClick={props.onNext} data-testid="round-next">
              {m.round_next({ count: Math.min(left, ROUND_SIZE) })}
              <ArrowRightIcon aria-hidden="true" className="size-[18px]" />
            </Button>
          )}
          <Button nativeButton={false} variant={left ? "outline" : "default"} render={<Link to="/dashboard" />} className="h-[52px] rounded-xl text-base font-semibold" data-testid="round-finish">
            {left ? m.round_enough() : m.round_finish()}
          </Button>
        </div>
      </section>
      {!userId && <GuestSave />}
    </SessionFrame>
  )
}
