import { useEffect, useRef, useState } from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { DIFFICULTIES, isExerciseModuleType, MODULES_WITH_DIFFICULTY, SESSION_FORMATS, type Difficulty, type SessionFormat } from "@shared/exercises/registry"
import type { CardState } from "@shared/learning/fsrs"
import { isNewCardChoice, newCardLimit, type AnswerPreference, type NewCardChoice } from "@shared/learning/plan"
import type { SessionMode } from "@shared/learning/rating"
import { Button } from "@/components/ui/button"
import { useSidebar } from "@/components/ui/sidebar"
import { LearningSession } from "@/components/learn/session"
import { usePack } from "@/lib/content"
import { useCardStates, useScheduler } from "@/lib/learning/progress"
import { m } from "@/paraglide/messages.js"

export interface SessionSearch {
  exercise?: string
  mode?: SessionMode
  answer?: AnswerPreference
  difficulty?: Difficulty
  format?: SessionFormat
  /** learn: new cards to take (10, 20 or all). */
  newCards?: NewCardChoice
}

// /learn/<pack>?exercise=flag-to-name&mode=learn&answer=auto&newCards=20
// /learn/<pack>?exercise=locate-on-map&difficulty=hard&format=time-trial
export const Route = createFileRoute("/_app/learn/$packId")({
  staticData: { title: m.page_learn_title, immersive: true },
  validateSearch: (search: Record<string, unknown>): SessionSearch => ({
    exercise: typeof search.exercise === "string" ? search.exercise : undefined,
    mode: search.mode === "practice" ? "practice" : undefined,
    answer: search.answer === "auto" || (typeof search.answer === "string" && isExerciseModuleType(search.answer)) ? (search.answer as AnswerPreference) : undefined,
    difficulty: (DIFFICULTIES as readonly unknown[]).includes(search.difficulty) ? (search.difficulty as Difficulty) : undefined,
    format: (SESSION_FORMATS as readonly unknown[]).includes(search.format) ? (search.format as SessionFormat) : undefined,
    newCards: isNewCardChoice(search.newCards) ? search.newCards : undefined,
  }),
  component: SessionPage,
})

function SessionPage() {
  const { packId } = Route.useParams()
  const search = Route.useSearch()
  const pack = usePack(packId)
  const states = useCardStates(pack.data?.pack.dataset, (id) => pack.data?.index.packs.find((p) => p.id === id)?.dataset)
  const sched = useScheduler()
  const [run, setRun] = useState(0)
  // A restart plans with what the last session left, even before the server has answered.
  const latest = useRef<{ exercise: string; cards: Map<string, CardState> } | null>(null)
  useCollapsedSidebar()

  if (pack.notFound) {
    return (
      <Centered>
        <p className="text-sm text-muted-foreground">{m.session_not_found()}</p>
        <Button nativeButton={false} render={<Link to="/learn" />} variant="outline" className="h-10 rounded-[10px] bg-card px-4">
          {m.nav_learn_today()}
        </Button>
      </Centered>
    )
  }
  if (!pack.data || !states.ready || !sched) {
    return (
      <Centered>
        <p className="text-sm text-muted-foreground" role="status">
          {m.session_loading()}
        </p>
      </Centered>
    )
  }

  const exercise = pack.data.pack.exercises.find((e) => e.id === search.exercise) ?? pack.data.pack.exercises[0]
  const modules = exercise.modules.map((module) => module.type)
  const preference: AnswerPreference = search.answer && (search.answer === "auto" || modules.includes(search.answer)) ? search.answer : "auto"
  // A time trial runs through every item, outside the schedule.
  const format = search.format
  const mode = format ? "practice" : (search.mode ?? "learn")
  const difficulty = modules.some((module) => MODULES_WITH_DIFFICULTY.includes(module)) ? (search.difficulty ?? "normal") : undefined
  const newLimit = newCardLimit(search.newCards)
  const cards = (latest.current?.exercise === exercise.id ? latest.current.cards : null) ?? states.cards.get(exercise.id) ?? new Map<string, CardState>()

  return (
    <LearningSession
      key={`${run}:${exercise.id}:${mode}:${preference}:${difficulty}:${format}:${newLimit}`}
      pack={pack.data}
      exercise={exercise}
      mode={mode}
      preference={preference}
      difficulty={difficulty}
      format={format}
      newLimit={newLimit}
      cards={cards}
      sched={sched}
      userId={states.userId}
      random={Math.random}
      onRestart={(last) => {
        latest.current = { exercise: exercise.id, cards: last }
        setRun((n) => n + 1)
      }}
    />
  )
}

function Centered({ children }: { children: React.ReactNode }) {
  return <div className="flex min-h-svh flex-col items-center justify-center gap-4 p-6 text-center">{children}</div>
}

/** The session uses the sidebar's icon rail (design canvas); the sidebar opens again afterwards. */
function useCollapsedSidebar() {
  const { open, setOpen } = useSidebar()
  const before = useRef(open)
  useEffect(() => {
    const restore = before.current
    setOpen(false)
    return () => setOpen(restore)
    // Only on entering and leaving the session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
