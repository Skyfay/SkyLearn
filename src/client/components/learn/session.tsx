import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { useQueryClient } from "@tanstack/react-query"
import { XIcon } from "lucide-react"
import { gemTier, nextGem } from "@shared/awards"
import type { Difficulty, SessionFormat } from "@shared/exercises/registry"
import { suggestAnswers, type TypedCandidate } from "@shared/learning/answer"
import type { CardState, Scheduler } from "@shared/learning/fsrs"
import type { AnswerPreference, Random } from "@shared/learning/plan"
import { MAP_ATTEMPTS, type SessionMode } from "@shared/learning/rating"
import { beats, scorePercent } from "@shared/learning/score"
import type { SessionUpload } from "@shared/learning/upload"
import { Button } from "@/components/ui/button"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { Flag } from "@/components/learn/flag"
import { MapBoard } from "@/components/learn/map-board"
import { MatchBoard } from "@/components/learn/match-board"
import { OrderBoard } from "@/components/learn/order-board"
import { TableBoard, type TableItem } from "@/components/learn/table-board"
import { clock, difficultyTitle, exerciseQuestion, exerciseTitle, relativeTime } from "@/components/learn/labels"
import { Gem, gemName } from "@/components/awards/gem"
import { itemAspect, itemNumber, itemText, localized, pictureProperty, type ContentExercise, type LoadedPack } from "@/lib/content"
import { keepGuestSession } from "@/lib/learning/guest-sessions"
import { flushOutbox, putInOutbox, type FlushResult } from "@/lib/learning/outbox"
import { useBests, type Best } from "@/lib/learning/bests"
import { candidate, useLearningSession, type Feedback, type MapState, type Task } from "@/lib/learning/use-learning-session"
import { useMap } from "@/lib/map/use-map"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { brand } from "@/lib/instance"

// The learning session of the design canvas ("Lern-Session", desktop and mobile): a top bar with
// "End", progress, timer and theme; the task in a card on a dotted ground; feedback below it (on
// phones as a sheet at the bottom); a summary at the end.

export interface SessionProps {
  pack: LoadedPack
  exercise: ContentExercise
  mode: SessionMode
  preference: AnswerPreference
  cards: Map<string, CardState>
  sched: Scheduler
  userId: string | undefined
  random: Random
  difficulty?: Difficulty
  format?: SessionFormat
  /** learn: how many new cards the session takes at most. */
  newLimit?: number
  /** Starts a new session (same settings) from the card states this one left. */
  onRestart: (cards: Map<string, CardState>) => void
}

type SaveStatus = "idle" | "saving" | FlushResult | "guest"

export function LearningSession(props: SessionProps) {
  const { pack, exercise, mode, userId } = props
  const queryClient = useQueryClient()
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("idle")

  const onRecord = useCallback(
    (upload: SessionUpload, open: boolean) => {
      if (!userId) {
        if (!open) {
          keepGuestSession(upload)
          setSaveStatus("guest")
          void queryClient.invalidateQueries({ queryKey: ["progress"] })
        }
        return
      }
      putInOutbox(userId, upload, open)
      if (open) return
      setSaveStatus("saving")
      void flushOutbox(userId).then((result) => {
        setSaveStatus(result)
        void queryClient.invalidateQueries({ queryKey: ["progress"] })
      })
    },
    [userId, queryClient],
  )

  const session = useLearningSession({ ...props, onRecord })
  const { state } = session
  // The best before this run, for the comparison at the end.
  const bests = useBests(props.format ? pack.pack.id : undefined, userId)
  const bestBefore = useRef<Best | null | undefined>(undefined)
  if (bestBefore.current === undefined && (bests.isSuccess || !userId)) {
    bestBefore.current = bests.data?.find((b) => b.exerciseId === exercise.id && b.format === props.format && b.difficulty === (props.difficulty ?? "")) ?? null
  }
  const isMap = exercise.modules.some((module) => module.type === "map-tap" || module.type === "table-tap")
  const navigate = useNavigate()
  const packTitle = localized(pack.pack.title)
  const backToTopic = () => void navigate({ to: "/topics/$packId", params: { packId: pack.pack.id } })

  // Keyboard: 1–4 answer, Enter continues, Esc ends.
  const ref = useRef(session)
  ref.current = session
  // Leaving the page mid-session keeps the answers given so far.
  useEffect(() => () => ref.current.close(), [])
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return
      const s = ref.current.state
      const inField = event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement
      if (event.key === "Escape") {
        if (s.phase === "task" || s.phase === "feedback") {
          event.preventDefault()
          ref.current.quit()
        }
        return
      }
      if (event.key === "Enter" && s.phase === "feedback" && !(event.target instanceof HTMLButtonElement)) {
        event.preventDefault()
        ref.current.next()
        return
      }
      if (!inField && s.phase === "task" && s.task?.kind === "single" && s.task.module === "multiple-choice") {
        const index = Number(event.key) - 1
        if (Number.isInteger(index) && index >= 0 && index < s.task.choices.length) {
          event.preventDefault()
          ref.current.choose(s.task.choices[index])
        }
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  if (state.phase === "done") {
    return (
      <SessionFrame>
        <Summary
          answers={state.answers}
          startedAt={state.startedAt}
          packTitle={packTitle}
          saveStatus={saveStatus}
          guest={!userId}
          weighted={isMap}
          itemCount={props.format ? pack.keys.length : undefined}
          format={props.format}
          exerciseId={exercise.id}
          difficulty={props.difficulty}
          bestBefore={bestBefore.current ?? null}
          onRestart={() => props.onRestart(session.cards)}
          onBack={backToTopic}
        />
      </SessionFrame>
    )
  }

  if (state.phase === "empty") {
    return (
      <SessionFrame>
        <section className="relative w-full max-w-[620px] overflow-hidden rounded-[20px] border bg-card p-8 text-center shadow-card">
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[16px_16px]" />
          <div className="relative flex flex-col items-center gap-3">
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{m.empty_title()}</h1>
            <p className="max-w-md text-sm text-muted-foreground">{m.empty_text()}</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              <Button
                nativeButton={false}
                render={<Link to="/learn/$packId" params={{ packId: pack.pack.id }} search={{ exercise: exercise.id, mode: "practice", answer: props.preference, ...(props.difficulty ? { difficulty: props.difficulty } : {}) }} />}
                className="h-10 rounded-[10px] px-4 font-semibold"
              >
                {m.pack_practice_all()}
              </Button>
              <Button variant="outline" className="h-10 rounded-[10px] bg-card px-4" onClick={backToTopic}>
                {m.summary_back()}
              </Button>
            </div>
          </div>
        </section>
      </SessionFrame>
    )
  }

  const progress = session.total ? state.done / session.total : 0
  const label = `${m.nav_learn_today()} · ${packTitle}`
  return (
    <div className="flex min-h-svh flex-col">
      <SessionTopBar label={label} done={state.done} total={session.total} progress={progress} startedAt={state.startedAt} onQuit={session.quit} />
      <SessionFrame wide={state.task?.kind === "map"}>
        {state.task?.kind === "map" && state.task.module === "table-tap" ? (
          <TableTask
            pack={pack}
            exercise={exercise}
            target={state.task.key}
            map={state.map}
            difficulty={props.difficulty ?? "normal"}
            onPick={session.pick}
          />
        ) : state.task?.kind === "map" ? (
          <MapTask
            pack={pack}
            exercise={exercise}
            target={state.task.key}
            map={state.map}
            difficulty={props.difficulty ?? "normal"}
            asked={state.done}
            total={session.total}
            onPick={session.pick}
            onZoomEnd={session.zoomed}
          />
        ) : state.task?.kind === "order" ? (
          <OrderBoard
            key={state.done}
            pack={pack}
            exercise={exercise}
            task={state.task}
            feedback={state.phase === "feedback" ? state.orderFeedback : null}
            onArrange={session.arrange}
            onNext={session.next}
          />
        ) : state.task?.kind === "match" ? (
          <MatchBoard
            pack={pack}
            exercise={exercise}
            task={state.task}
            matched={state.matched}
            missed={state.missed}
            onPair={session.pair}
            feedback={state.matchFeedback}
            onNext={session.next}
          />
        ) : state.task ? (
          <SingleTask
            key={`${state.done}-${state.task.key}`}
            pack={pack}
            exercise={exercise}
            task={state.task}
            feedback={state.phase === "feedback" ? state.feedback : null}
            mode={mode}
            onChoose={session.choose}
            onType={session.type}
            onNext={session.next}
          />
        ) : null}
        {state.task?.kind !== "map" && state.task?.kind !== "order" && <p className="hidden text-xs text-muted-foreground-2 md:block">{m.session_keyboard_hint()}</p>}
      </SessionFrame>
    </div>
  )
}

/** The dotted ground the task sits on. */
function SessionFrame({ children, wide }: { children: ReactNode; wide?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-1 flex-col items-center gap-[18px] px-[18px] pt-5 md:gap-[22px] md:bg-[radial-gradient(var(--dots)_1px,transparent_1px)] md:bg-size-[18px_18px] md:px-6 md:pt-7 md:pb-10",
        wide ? "gap-3 px-3 pt-3 pb-6" : "pb-40",
      )}
    >
      {children}
    </div>
  )
}

/** A map-tap task: the country to find above the map, with the tries left. */
function MapTask(props: {
  pack: LoadedPack
  exercise: ContentExercise
  target: string
  map: MapState
  difficulty: Difficulty
  asked: number
  total: number
  onPick: (key: string) => void
  onZoomEnd: () => void
}) {
  const { pack, exercise } = props
  const mapId = String(exercise.modules.find((module) => module.type === "map-tap")?.config.map ?? "")
  const { map, error } = useMap(mapId)
  const nameOf = (key: string) => itemText(pack.items.get(key), "name")
  // What to find: a country by its name (shown with its flag), or by its flag or capital alone.
  const byName = exercise.prompt === "name"
  const imagePrompt = pack.dataset.properties[exercise.prompt]?.type === "image"
  const promptValue = itemText(pack.items.get(props.target), exercise.prompt)
  const picture = pictureProperty(pack.dataset)
  const flagOf = (key: string) =>
    (byName && picture) || imagePrompt ? itemText(pack.items.get(key), byName ? picture! : exercise.prompt) || undefined : undefined
  const promptOf = byName ? undefined : (key: string) => (imagePrompt ? "" : itemText(pack.items.get(key), exercise.prompt))
  const flag = flagOf(props.target)
  const left = MAP_ATTEMPTS - props.map.misses.length
  return (
    <div className="flex w-full max-w-[1100px] flex-col gap-3">
      <section className="flex items-center justify-between gap-4 rounded-2xl border bg-card px-4 py-3 shadow-card md:px-5" aria-live="polite">
        <div className="flex min-w-0 items-center gap-3">
          {flag && <Flag src={flag} label="" className="h-10 flex-none rounded-[8px] md:h-12" />}
          <div className="flex min-w-0 flex-col">
            <span className="text-[13px] text-muted-foreground">{byName ? m.map_find() : exerciseQuestion(exercise.id)}</span>
            {!imagePrompt && (
              <h1 className="truncate text-[22px] font-semibold tracking-[-0.02em] text-brand-text md:text-[26px]" data-testid="map-target" data-key={props.target}>
                {byName ? nameOf(props.target) : promptValue}
              </h1>
            )}
            {imagePrompt && <span className="sr-only" data-testid="map-target" data-key={props.target} />}
          </div>
        </div>
        <div className="flex flex-none flex-col items-end gap-1.5">
          <span className="flex gap-1" role="img" aria-label={m.map_tries_left({ count: left })} data-testid="map-tries" data-left={left}>
            {Array.from({ length: MAP_ATTEMPTS }, (_, i) => (
              <span key={i} className={cn("size-2.5 rounded-full", i < left ? "bg-primary" : "bg-destructive/60")} />
            ))}
          </span>
          <span className="font-mono text-xs text-muted-foreground">{difficultyTitle(props.difficulty)}</span>
        </div>
      </section>
      {map ? (
        <MapBoard
          map={map}
          items={pack.keys}
          target={props.map.ending ? null : props.target}
          last={props.map.ending ? props.target : null}
          results={props.map.results}
          difficulty={props.difficulty}
          wrong={props.map.wrong}
          revealed={props.map.revealed}
          pickId={props.map.pickId}
          nameOf={nameOf}
          flagOf={flagOf}
          promptOf={promptOf}
          onPick={props.onPick}
          onZoomEnd={props.onZoomEnd}
        />
      ) : (
        <p className="py-16 text-center text-sm text-muted-foreground" role="status">
          {error ? m.content_error() : m.session_loading()}
        </p>
      )}
    </div>
  )
}

/** A table-tap task: the element to find above the periodic table, with the tries left. */
function TableTask(props: { pack: LoadedPack; exercise: ContentExercise; target: string; map: MapState; difficulty: Difficulty; onPick: (key: string) => void }) {
  const { pack, exercise } = props
  const elements = useMemo<TableItem[]>(
    () => pack.dataset.items.map((item) => ({ key: item.key, number: itemNumber(item, exercise.answer), symbol: itemText(item, "symbol") })),
    [pack.dataset.items, exercise.answer],
  )
  const nameOf = (key: string) => itemText(pack.items.get(key), "name")
  const left = MAP_ATTEMPTS - props.map.misses.length
  return (
    <div className="flex w-full max-w-[1100px] flex-col gap-3">
      <section className="flex items-center justify-between gap-4 rounded-2xl border bg-card px-4 py-3 shadow-card md:px-5" aria-live="polite">
        <div className="flex min-w-0 flex-col">
          <span className="text-[13px] text-muted-foreground">{exerciseQuestion(exercise.id)}</span>
          <h1 className="truncate text-[22px] font-semibold tracking-[-0.02em] text-brand-text md:text-[26px]" data-testid="map-target" data-key={props.target}>
            {itemText(pack.items.get(props.target), exercise.prompt)}
          </h1>
        </div>
        <div className="flex flex-none flex-col items-end gap-1.5">
          <span className="flex gap-1" role="img" aria-label={m.map_tries_left({ count: left })} data-testid="map-tries" data-left={left}>
            {Array.from({ length: MAP_ATTEMPTS }, (_, i) => (
              <span key={i} className={cn("size-2.5 rounded-full", i < left ? "bg-primary" : "bg-destructive/60")} />
            ))}
          </span>
          <span className="font-mono text-xs text-muted-foreground">{difficultyTitle(props.difficulty)}</span>
        </div>
      </section>
      <TableBoard
        elements={elements}
        items={pack.keys}
        target={props.target}
        last={props.map.ending ? props.target : null}
        results={props.map.results}
        difficulty={props.difficulty}
        wrong={props.map.wrong}
        revealed={props.map.revealed}
        pickId={props.map.pickId}
        nameOf={nameOf}
        onPick={props.onPick}
      />
    </div>
  )
}

function useElapsed(startedAt: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  return now - startedAt
}

function SessionTopBar(props: { label: string; done: number; total: number; progress: number; startedAt: number; onQuit: () => void }) {
  const elapsed = useElapsed(props.startedAt)
  const count = `${props.done} / ${props.total}`
  const bar = (className: string) => (
    <div
      role="progressbar"
      aria-label={m.session_progress_label()}
      aria-valuemin={0}
      aria-valuemax={props.total}
      aria-valuenow={props.done}
      className={cn("overflow-hidden rounded-full bg-secondary", className)}
    >
      <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${Math.round(props.progress * 100)}%` }} />
    </div>
  )
  return (
    <>
      <header className="hidden h-[60px] items-center gap-4 border-b px-6 md:flex">
        <Button variant="outline" className="h-[34px] gap-1.5 rounded-[9px] bg-transparent px-3 text-[13px] font-normal text-muted-foreground" onClick={props.onQuit}>
          <XIcon aria-hidden="true" />
          {m.session_quit()}
        </Button>
        <div className="flex min-w-[120px] flex-1 flex-col gap-1.5">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span className="truncate">{props.label}</span>
            <span className="font-mono" data-testid="session-count">
              {count}
            </span>
          </div>
          {bar("h-1")}
        </div>
        <span className="font-mono text-[13px] text-muted-foreground" aria-label={m.session_elapsed()}>
          {clock(elapsed)}
        </span>
        <ThemeToggle />
      </header>
      <header className="flex items-center gap-2.5 px-3 pt-3 md:hidden">
        <button type="button" onClick={props.onQuit} aria-label={m.session_quit_label()} className="inline-flex size-11 flex-none items-center justify-center text-muted-foreground">
          <XIcon aria-hidden="true" className="size-[22px]" />
        </button>
        {bar("h-1.5 flex-1")}
        <span className="pr-1 font-mono text-[13px] text-muted-foreground">{count.replaceAll(" ", "")}</span>
        <ThemeToggle />
      </header>
    </>
  )
}

const cardClass = "flex w-full max-w-[620px] flex-col gap-[18px] md:gap-[22px] md:rounded-[20px] md:border md:bg-card md:p-7 md:shadow-card"

function SingleTask(props: {
  pack: LoadedPack
  exercise: ContentExercise
  task: Extract<Task, { kind: "single" }>
  feedback: Feedback | null
  mode: SessionMode
  onChoose: (key: string) => void
  onType: (input: string) => void
  onNext: () => void
}) {
  const { pack, exercise, task, feedback } = props
  const item = pack.items.get(task.key)
  const imagePrompt = pack.dataset.properties[exercise.prompt]?.type === "image"
  const imageAnswer = pack.dataset.properties[exercise.answer]?.type === "image"
  const answered = !!feedback
  const packTitle = localized(pack.pack.title)
  const textAnswer = pack.dataset.properties[exercise.answer]?.type === "text"
  // Suggestions come from every item of the pack, so they never give the answer away on their own.
  const candidates = useMemo(
    () => (task.module === "type-in" && task.help === "suggest" ? pack.keys.map((key) => candidate(pack, key, exercise.answer)) : null),
    [pack, exercise.answer, task.module, task.help],
  )

  return (
    <>
      <section className={cardClass} aria-live="polite">
        <span className="text-[13px] text-muted-foreground md:hidden">{packTitle}</span>
        <div className="flex justify-center pt-2.5 pb-1 md:py-2">
          {imagePrompt ? (
            <Flag src={itemText(item, exercise.prompt)} className="h-[180px] md:h-[160px]" />
          ) : (
            <p
              className={cn(
                "text-center font-semibold tracking-[-0.03em] text-balance text-brand-text",
                // A described prompt (a god's domain) is a sentence, not a name.
                itemText(item, exercise.prompt).length > 32 ? "text-[22px] md:text-[26px]" : "text-[30px] md:text-[34px]",
              )}
            >
              {itemText(item, exercise.prompt)}
            </p>
          )}
        </div>
        <h1 className="text-center text-2xl font-semibold tracking-[-0.02em] md:text-[22px]">{exerciseQuestion(exercise.id)}</h1>
        {task.module === "type-in" ? (
          <TypeIn
            answered={answered}
            onType={props.onType}
            candidates={candidates}
            freeHint={task.help === "free" && textAnswer}
            numeric={exercise.modules.find((module) => module.type === "type-in")?.config?.keyboard === "numeric"}
          />
        ) : (
          <div className={cn("grid gap-2.5", imageAnswer ? "grid-cols-2" : "grid-cols-1 md:grid-cols-2")}>
            {task.choices.map((key, index) => {
              const state = !feedback ? "open" : key === task.key ? "right" : key === feedback.givenKey ? "wrong" : "other"
              const choiceItem = pack.items.get(key)
              return (
                <button
                  key={key}
                  type="button"
                  disabled={answered}
                  onClick={() => props.onChoose(key)}
                  data-key={key}
                  data-state={state}
                  aria-label={
                    imageAnswer
                      ? answered
                        ? pictureOf(exercise.answer, itemText(choiceItem, "name"))
                        : m.option_number({ number: index + 1 })
                      : undefined
                  }
                  className={cn(
                    "flex items-center gap-3 rounded-[14px] border border-border-strong bg-background px-4 text-left text-base font-medium transition-colors md:rounded-xl md:px-3.5 md:text-[15px]",
                    imageAnswer ? "justify-center p-3 md:p-3" : "min-h-14 py-2 md:min-h-[54px]",
                    state === "open" && "cursor-pointer hover:border-brand-line hover:bg-brand-soft/40",
                    state === "right" && "border-success-line bg-success-soft font-semibold text-success",
                    state === "wrong" && "border-destructive-line bg-destructive-soft font-semibold text-destructive",
                    state === "other" && "text-muted-foreground",
                  )}
                >
                  <span className="hidden size-6 flex-none items-center justify-center rounded-md border border-border-strong font-mono text-xs text-muted-foreground md:inline-flex">
                    {index + 1}
                  </span>
                  {imageAnswer ? (
                    <Flag src={itemText(choiceItem, exercise.answer)} className="h-[72px] md:h-[84px]" />
                  ) : (
                    itemText(choiceItem, exercise.answer)
                  )}
                </button>
              )
            })}
          </div>
        )}
      </section>
      {feedback ? (
        <FeedbackPanel pack={pack} exercise={exercise} feedback={feedback} mode={props.mode} onNext={props.onNext} />
      ) : (
        <p className="fixed inset-x-0 bottom-0 px-[18px] pt-[18px] pb-[30px] text-center text-[13px] text-muted-foreground-2 md:hidden">{m.session_tap_answer()}</p>
      )}
    </>
  )
}

/**
 * The answer field. With candidates it is a combobox: from the first letter it lists the items of
 * the pack that fit; arrow keys move through them, Enter or a tap answers with the one picked.
 */
function TypeIn({
  answered,
  onType,
  candidates,
  freeHint,
  numeric,
}: {
  answered: boolean
  onType: (input: string) => void
  candidates: readonly TypedCandidate[] | null
  freeHint: boolean
  /** Numbers only: phones show their number pad. */
  numeric?: boolean
}) {
  const [value, setValue] = useState("")
  const [active, setActive] = useState(-1)
  const [open, setOpen] = useState(true)
  const input = useRef<HTMLInputElement>(null)
  const listId = useId()
  const hintId = useId()
  useEffect(() => {
    if (!answered) input.current?.focus()
  }, [answered])
  const suggestions = useMemo(() => (candidates && !answered ? suggestAnswers(value, candidates, getLocale()) : []), [candidates, answered, value])
  const shown = open && suggestions.length > 0
  const answer = (text: string) => {
    if (answered || !text.trim()) return
    setValue(text)
    setOpen(false)
    onType(text)
  }
  const hint = candidates ? m.typein_suggest_hint() : freeHint ? m.typein_free_hint() : null
  return (
    <form
      className="flex flex-col gap-2.5"
      onSubmit={(event) => {
        event.preventDefault()
        answer(value)
      }}
    >
      <label htmlFor="type-in" className="sr-only">
        {m.typein_label()}
      </label>
      <input
        id="type-in"
        ref={input}
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          setOpen(true)
          setActive(-1)
        }}
        onKeyDown={(event) => {
          if (!suggestions.length) return
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault()
            const step = event.key === "ArrowDown" ? 1 : -1
            setOpen(true)
            setActive((i) => (shown ? (i + step + suggestions.length) % suggestions.length : step > 0 ? 0 : suggestions.length - 1))
          } else if (event.key === "Enter" && shown && active >= 0) {
            event.preventDefault()
            answer(suggestions[active].text)
          } else if (event.key === "Escape" && shown) {
            // Closes the list instead of ending the session.
            event.preventDefault()
            setOpen(false)
            setActive(-1)
          }
        }}
        disabled={answered}
        placeholder={m.typein_placeholder()}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        enterKeyHint="done"
        inputMode={numeric ? "numeric" : undefined}
        role={candidates ? "combobox" : undefined}
        aria-autocomplete={candidates ? "list" : undefined}
        aria-expanded={candidates ? shown : undefined}
        aria-controls={candidates ? listId : undefined}
        aria-activedescendant={shown && active >= 0 ? `${listId}-${active}` : undefined}
        aria-describedby={hint ? hintId : undefined}
        className="h-14 w-full rounded-[14px] border border-border-strong bg-background px-4 text-base outline-none focus-visible:border-brand-line focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-70 md:h-[54px] md:rounded-xl"
      />
      {candidates && (
        <ul
          id={listId}
          role="listbox"
          aria-label={m.typein_suggestions()}
          className={cn("flex flex-col overflow-hidden rounded-[14px] border border-border-strong bg-popover text-popover-foreground shadow-card md:rounded-xl", !shown && "hidden")}
        >
          {suggestions.map((suggestion, index) => (
            <li
              key={suggestion.key}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              data-key={suggestion.key}
              // Keeps the focus in the field, so the keyboard stays open on phones.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => answer(suggestion.text)}
              onMouseEnter={() => setActive(index)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center border-b px-4 text-base last:border-b-0 md:min-h-10 md:px-3.5 md:text-[15px]",
                index === active && "bg-brand-soft text-brand-text",
              )}
            >
              {suggestion.text}
            </li>
          ))}
        </ul>
      )}
      {hint && (
        <p id={hintId} className="text-[13px] text-muted-foreground">
          {hint}
        </p>
      )}
      <div className="flex gap-2.5">
        <Button type="submit" disabled={answered || !value.trim()} className="h-12 flex-1 rounded-xl font-semibold">
          {m.typein_check()}
        </Button>
        <Button type="button" variant="outline" disabled={answered} className="h-12 rounded-xl bg-card px-4" onClick={() => onType("")}>
          {m.typein_skip()}
        </Button>
      </div>
    </form>
  )
}

function FeedbackPanel(props: { pack: LoadedPack; exercise: ContentExercise; feedback: Feedback; mode: SessionMode; onNext: () => void }) {
  const { pack, exercise, feedback } = props
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => button.current?.focus(), [])
  const imageAnswer = pack.dataset.properties[exercise.answer]?.type === "image"
  // The right answer as text: the item's name for a flag, else the answer itself (a capital).
  const item = pack.items.get(feedback.key)
  const name = (!imageAnswer && itemText(item, exercise.answer)) || itemText(item, "name")
  const given = feedback.givenKey ? itemText(pack.items.get(feedback.givenKey), "name") : ""

  const title = feedback.correct
    ? feedback.typo
      ? m.feedback_typo({ name })
      : imageAnswer
        ? exercise.answer === "arms"
          ? m.feedback_correct_arms({ name })
          : m.feedback_correct_flag({ name })
        : m.feedback_correct_name({ name })
    : imageAnswer && given
      ? exercise.answer === "arms"
        ? m.feedback_wrong_arms({ given })
        : m.feedback_wrong_flag({ given })
      : m.feedback_wrong_name({ name })

  // Asked or answered with a picture: its official proportions (flags only; the picture stays 4:3).
  const picture = [exercise.prompt, exercise.answer].find((property) => pack.dataset.properties[property]?.type === "image")
  const aspect = picture ? itemAspect(pack.dataset, item) : ""

  const notes: string[] = []
  if (!feedback.correct) {
    // Look-alikes of the picture asked or answered with (flags, coats of arms).
    const similar = (picture && pack.dataset.similar[picture]) || []
    const lookAlike = feedback.givenKey && similar.some((group) => group.includes(feedback.key) && group.includes(feedback.givenKey!))
    if (lookAlike) notes.push(m.feedback_similar({ given }))
    const hint = pack.items.get(feedback.key)?.hint
    if (hint) notes.push(hint)
    if (feedback.again) notes.push(m.feedback_again())
  } else if (feedback.nextDue !== null) {
    notes.push(m.feedback_next_review({ when: relativeTime(feedback.nextDue) }))
  } else if (props.mode === "practice") {
    notes.push(m.feedback_practice())
  }

  return (
    // On phones a sheet at the bottom; the soft tints are translucent, so it gets an opaque ground.
    <div className="fixed inset-x-0 bottom-0 z-10 bg-background md:static md:w-full md:max-w-[620px] md:bg-transparent">
      <div
        role="status"
        data-testid="feedback"
        data-correct={feedback.correct}
        className={cn(
          "flex flex-col gap-3.5 border-t px-[18px] pt-[18px] pb-[30px]",
          "md:flex-row md:flex-wrap md:items-center md:rounded-2xl md:border md:px-[18px] md:py-4",
          feedback.correct ? "border-success-line bg-success-soft" : "border-destructive-line bg-destructive-soft",
        )}
      >
        <div className="flex flex-col gap-1 md:min-w-[260px] md:flex-1 md:gap-[3px]">
          <strong className={cn("text-[17px] md:text-[15px]", feedback.correct ? "text-success" : "text-destructive")}>{title}</strong>
          {notes.length > 0 && <span className="text-sm leading-[1.45] text-muted-foreground md:text-[13px]">{notes.join(" ")}</span>}
          {aspect && (
            <span data-testid="feedback-aspect" className="text-sm leading-[1.45] text-muted-foreground md:text-[13px]">
              {m.feedback_aspect({ name: itemText(item, "name"), ratio: aspect })}
            </span>
          )}
        </div>
        <Button ref={button} onClick={props.onNext} className="h-[54px] rounded-[14px] text-base font-semibold md:h-[42px] md:rounded-[10px] md:px-[18px] md:text-sm">
          {m.session_next()} <span className="hidden font-mono text-[11px] opacity-75 md:inline">↵</span>
        </Button>
      </div>
    </div>
  )
}

function Summary(props: {
  answers: { correct: boolean; itemKey: string; durationMs: number; answeredAt: number; attempt?: number }[]
  startedAt: number
  packTitle: string
  saveStatus: SaveStatus
  guest: boolean
  /** map-tap: the result weighs the tries (100 / 50 / 25 %). */
  weighted: boolean
  /** Items a time trial should have asked. */
  itemCount: number | undefined
  format: SessionFormat | undefined
  exerciseId: string
  difficulty: Difficulty | undefined
  bestBefore: Best | null
  onRestart: () => void
  onBack: () => void
}) {
  const total = props.answers.length
  const right = props.answers.filter((a) => a.correct).length
  const last = props.answers[total - 1]?.answeredAt ?? props.startedAt
  const elapsed = last - props.startedAt
  const percent = props.weighted || props.format ? scorePercent(props.answers, props.itemCount) : total ? Math.round((right / total) * 100) : null
  const complete = props.format === "time-trial" && props.itemCount !== undefined && new Set(props.answers.map((a) => a.itemKey)).size === props.itemCount
  const run = { scorePercent: percent ?? 0, timeMs: elapsed }
  const record = complete && !props.guest ? (beats(run, props.bestBefore) ? (props.bestBefore ? "improved" : "first") : "kept") : null
  const status =
    total === 0
      ? m.summary_nothing()
      : props.guest
        ? null
        : { idle: m.summary_saving(), saving: m.summary_saving(), done: m.summary_saved(), nothing: m.summary_saved(), offline: m.summary_offline(), unauthorized: m.summary_signin(), guest: null }[props.saveStatus]

  const stats = [
    { label: m.summary_answers(), value: String(total) },
    { label: props.weighted || props.format ? m.summary_score() : m.summary_accuracy(), value: total && percent !== null ? `${formatPercent(percent)} %` : "–" },
    { label: m.summary_time(), value: clock(elapsed) },
    { label: m.summary_cards(), value: String(new Set(props.answers.map((a) => a.itemKey)).size) },
  ]

  return (
    <>
      <section className="flex w-full max-w-[620px] flex-col gap-5 rounded-[20px] border bg-card p-6 shadow-card md:p-7" data-testid="summary">
        <div className="flex flex-col gap-1">
          <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{m.summary_title()}</h1>
          <p className="text-sm text-muted-foreground">{m.summary_lead({ pack: props.packTitle })}</p>
        </div>
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="flex flex-col gap-1 rounded-[14px] border bg-background px-4 py-3.5">
              <dt className="text-xs text-muted-foreground">{stat.label}</dt>
              <dd className="font-mono text-2xl font-semibold tracking-[-0.03em]">{stat.value}</dd>
            </div>
          ))}
        </dl>
        {record && (
          <p className="rounded-[14px] border border-brand-line bg-brand-soft px-4 py-3 text-sm" data-testid="best" data-record={record}>
            {record === "first"
              ? m.best_first()
              : record === "improved"
                ? m.best_improved({ percent: formatPercent(props.bestBefore!.scorePercent), time: clock(props.bestBefore!.timeMs) })
                : m.best_kept({ percent: formatPercent(props.bestBefore!.scorePercent), time: clock(props.bestBefore!.timeMs) })}
          </p>
        )}
        {complete && !props.guest && percent !== null && (
          <GemResult
            percent={percent}
            before={props.bestBefore?.scorePercent ?? null}
            line={[exerciseTitle(props.exerciseId), props.difficulty ? difficultyTitle(props.difficulty) : null, `${formatPercent(percent)} %`, clock(elapsed)].filter(Boolean).join(" · ")}
            packTitle={props.packTitle}
          />
        )}
        {props.format === "time-trial" && !complete && total > 0 && <p className="text-[13px] text-muted-foreground">{m.best_incomplete()}</p>}
        {status && (
          <p className="text-[13px] text-muted-foreground" role="status" data-testid="save-status" data-status={props.saveStatus}>
            {status}
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          <Button className="h-10 rounded-[10px] px-4 font-semibold" onClick={props.onRestart}>
            {m.summary_learn_more()}
          </Button>
          <Button variant="outline" className="h-10 rounded-[10px] bg-card px-4" onClick={props.onBack}>
            {m.summary_back()}
          </Button>
        </div>
      </section>
      {props.guest && total > 0 && (
        <section className="relative flex w-full max-w-[620px] flex-col gap-3 overflow-hidden rounded-[20px] border border-brand-line bg-brand-soft p-6" data-testid="guest-save">
          <h2 className="text-[17px] font-semibold">{m.guest_save_title()}</h2>
          <p className="text-sm leading-[1.5] text-muted-foreground">{m.guest_save_text(brand)}</p>
          <div className="flex flex-wrap gap-2">
            <Button nativeButton={false} render={<Link to="/login" search={{ tab: "register" }} />} className="h-10 rounded-[10px] px-4 font-semibold">
              {m.guest_create_account()}
            </Button>
            <Button nativeButton={false} render={<Link to="/login" />} variant="outline" className="h-10 rounded-[10px] bg-card px-4">
              {m.sign_in()}
            </Button>
          </div>
        </section>
      )}
    </>
  )
}

/**
 * The gem after a complete run (design canvas, "Neuer Edelstein"): a new or better stone is
 * celebrated, otherwise the gem held so far is shown; both say how far the next stone is.
 */
function GemResult(props: { percent: number; before: number | null; line: string; packTitle: string }) {
  const tier = gemTier(props.percent)
  const held = Math.max(props.percent, props.before ?? 0)
  const isNew = tier > gemTier(props.before ?? 0)
  const shown = isNew ? tier : gemTier(held)
  const next = nextGem(held)
  return (
    <div className="relative flex flex-col items-center gap-3 overflow-hidden rounded-2xl border px-5 py-6 text-center" data-testid="gem-result" data-tier={shown} data-new={isNew}>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[18px_18px]" />
      <span className="relative font-mono text-xs tracking-[0.08em] text-muted-foreground uppercase">{isNew ? m.gem_new() : m.gem_yours()}</span>
      <Gem tier={shown} size={84} className="relative" />
      {shown > 0 && <h2 className="relative text-[22px] font-semibold tracking-[-0.03em]">{m.gem_for({ gem: gemName(shown), pack: props.packTitle })}</h2>}
      <p className="relative text-sm text-muted-foreground">{props.line}</p>
      <p className="relative flex items-center gap-2 text-[13px] text-muted-foreground">
        {next && <Gem tier={next.tier} size={22} decorative />}
        {next ? m.gem_next({ missing: formatPercent(next.missing), gem: gemName(next.tier) }) : m.gem_top()}
      </p>
    </div>
  )
}

/** 97.8 → "97.8", 100 → "100", in the current language. */
/** "Flag of Spain", "Coat of arms of Bern": the accessible name of an answered picture. */
function pictureOf(property: string, name: string): string {
  return property === "arms" ? m.arms_of({ name }) : m.flag_of({ name })
}

function formatPercent(value: number): string {
  return new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(value)
}
