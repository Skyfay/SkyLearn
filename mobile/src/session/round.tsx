import { Stack, useRouter } from "expo-router"
import { useEffect, useRef, useState } from "react"
import { View } from "react-native"
import type { UploadAnswer } from "@shared/learning/upload"
import { itemText, usePack, type ContentExercise, type LoadedPack } from "@/lib/content"
import { useLearningSession } from "@/lib/learning/use-learning-session"
import { keepSession } from "~/lib/history"
import { settings } from "~/lib/settings"
import { useSummaries, type Run } from "~/lib/summaries"
import { useColors } from "~/ui/theme"
import { BoardTask } from "./board-task"
import { ChoiceTask } from "./choice-task"
import { Summary } from "./summary"

export interface Answered extends Pick<UploadAnswer, "correct" | "durationMs"> {
  name: string
}

/** One or more sessions in a row, with one progress bar and one result. */
export function Round({ runs }: { runs: Run[] }) {
  const router = useRouter()
  const colors = useColors()
  const [at, setAt] = useState(0)
  const [answers, setAnswers] = useState<Answered[]>([])
  const run = runs[at]
  const planned = runs.slice(at + 1).reduce((sum, { cards }) => sum + cards.size, 0)

  const over = (given: Answered[], quit: boolean) => {
    const all = [...answers, ...given]
    if (quit && !all.length) return router.back()
    setAnswers(all)
    setAt(quit ? runs.length : at + 1)
  }
  // Opened without anything to play, for example by a link.
  const nothing = !runs.length
  useEffect(() => {
    if (nothing) router.replace("/")
  }, [nothing, router])

  return (
    <View style={{ flex: 1, backgroundColor: colors.page }}>
      {run ? <LoadedRun key={at} run={run} before={answers.length} planned={planned} onOver={over} /> : !nothing && <Summary runs={runs} answers={answers} />}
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
  return pack && exercise ? <Playing {...props} pack={pack} exercise={exercise} /> : null
}

function Playing({ run, before, planned, onOver, pack, exercise }: RunProps & { pack: LoadedPack; exercise: ContentExercise }) {
  const { sched } = useSummaries()
  const [difficulty] = useState(() => settings.get().difficulty)
  const isBoard = exercise.modules.some(({ type }) => type === "map-tap" || type === "table-tap")
  const session = useLearningSession({
    pack,
    exercise,
    mode: run.mode,
    preference: "multiple-choice",
    cards: run.cards,
    sched: sched!,
    random: Math.random,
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
    const given = state.answers.map(({ itemKey, correct, durationMs }) => ({ correct, durationMs, name: itemText(pack.items.get(itemKey), "name") }))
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
          <ChoiceTask
            pack={pack}
            exercise={exercise}
            taskId={`${state.done - (state.feedback ? 1 : 0)}`}
            target={task.key}
            choices={task.choices}
            feedback={state.feedback}
            progress={progress}
            onChoose={session.choose}
            onNext={session.next}
            onQuit={leave}
          />
        )
      )}
    </>
  )
}
