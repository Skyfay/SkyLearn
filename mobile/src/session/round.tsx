import { Stack, useRouter } from "expo-router"
import { useEffect, useMemo, useRef, useState } from "react"
import { View } from "react-native"
import { answerFor } from "@shared/learning/pack-settings"
import { cardId } from "@shared/learning/selection"
import type { UploadAnswer } from "@shared/learning/upload"
import { itemText, usePack, type ContentExercise, type LoadedPack } from "@/lib/content"
import { useLearningSession } from "@/lib/learning/use-learning-session"
import { keepSession } from "~/lib/history"
import { settings } from "~/lib/settings"
import { playableModules, useSummaries, type Run } from "~/lib/summaries"
import { useColors } from "~/ui/theme"
import { BoardTask } from "./board-task"
import { SingleTask } from "./single-task"
import { Summary } from "./summary"

export interface Answered extends Pick<UploadAnswer, "correct" | "durationMs"> {
  /** The card, which a round can ask again after a mistake. */
  card: string
  name: string
}

/** One or more sessions in a row, with one progress bar and one result. */
export function Round({ runs }: { runs: Run[] }) {
  const router = useRouter()
  const colors = useColors()
  const [at, setAt] = useState(0)
  const [answers, setAnswers] = useState<Answered[]>([])
  const run = runs[at]
  const planned = runs.slice(at + 1).reduce((sum, { dueKeys = [] }) => sum + dueKeys.length, 0)

  const [stopped, setStopped] = useState(false)

  const over = (given: Answered[], quit: boolean) => {
    const all = [...answers, ...given]
    if (quit && !all.length) return router.back()
    setAnswers(all)
    setStopped(quit)
    setAt(quit ? runs.length : at + 1)
  }
  // Opened without anything to play, for example by a link.
  const nothing = !runs.length
  useEffect(() => {
    if (nothing) router.replace("/")
  }, [nothing, router])

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {run ? <LoadedRun key={at} run={run} before={answers.length} planned={planned} onOver={over} /> : !nothing && <Summary runs={runs} answers={answers} complete={!stopped} />}
    </View>
  )
}

interface RunProps {
  run: Run
  /** Answers of this round so far, and cards that follow after this session. */
  before: number
  planned: number
  onOver: (answers: Answered[], quit: boolean) => void
}

function LoadedRun(props: RunProps) {
  const { data: pack } = usePack(props.run.packId)
  const exercise = pack?.pack.exercises.find(({ id }) => id === props.run.exerciseId)
  // The session only asks what the app can show.
  const playable = useMemo(() => exercise && { ...exercise, modules: playableModules(exercise) }, [exercise])
  return pack && playable ? <Playing {...props} pack={pack} exercise={playable} /> : null
}

function Playing({ run, before, planned, onOver, pack, exercise }: RunProps & { pack: LoadedPack; exercise: ContentExercise }) {
  const { sched } = useSummaries()
  // As they are when the session begins.
  const [{ answer, difficulty = "normal" }] = useState(() => settings.get().packs[run.packId] ?? {})
  const isBoard = exercise.modules.some(({ type }) => type === "map-tap" || type === "table-tap")
  const session = useLearningSession({
    pack,
    exercise,
    mode: run.mode,
    preference: answerFor(exercise.modules.map(({ type }) => type), answer),
    cards: run.cards,
    sched: sched!,
    random: Math.random,
    dueKeys: run.dueKeys,
    newLimit: run.newLimit,
    onRecord: keepSession,
    ...(isBoard ? { difficulty } : {}),
  })
  const { state } = session

  // The system can take the screen away, with the back button of Android for example.
  const latest = useRef(session)
  useEffect(() => {
    latest.current = session
  })
  useEffect(() => () => latest.current.close(), [])

  const quit = useRef(false)
  const ended = state.phase === "done" || state.phase === "empty"
  useEffect(() => {
    if (!ended) return
    const given = state.answers.map(({ itemKey, correct, durationMs }) => ({ card: cardId(pack.pack.dataset, exercise.id, itemKey), correct, durationMs, name: itemText(pack.items.get(itemKey), "name") }))
    onOver(given, quit.current)
    // Only once, when the session is over.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ended])
  const leave = () => {
    quit.current = true
    session.quit()
  }

  if (ended || !state.task) return null
  const progress = { done: before + state.done, total: before + session.total + planned }
  const { task } = state
  const table = task.kind === "map" && task.module === "table-tap"
  return (
    <>
      <Stack.Screen options={{ orientation: table ? "default" : "portrait_up" }} />
      {task.kind === "map" ? (
        <BoardTask pack={pack} exercise={exercise} target={task.key} table={table} state={state.map} difficulty={difficulty} progress={progress} onPick={session.pick} onMoved={session.zoomed} onQuit={leave} />
      ) : (
        task.kind === "single" && (
          <SingleTask
            pack={pack}
            exercise={exercise}
            taskId={`${state.done - (state.feedback ? 1 : 0)}`}
            task={task}
            streak={session.streak}
            feedback={state.feedback}
            progress={progress}
            onChoose={session.choose}
            onType={session.type}
            onShowChoices={session.canShowChoices ? session.showChoices : undefined}
            onNext={session.next}
            onQuit={leave}
          />
        )
      )}
    </>
  )
}
