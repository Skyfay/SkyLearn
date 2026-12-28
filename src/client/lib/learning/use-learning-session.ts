import { useCallback, useEffect, useReducer, useRef } from "react"
import { QUESTION_TIME_LIMIT_MS, SURVIVAL_MODULES, survivalLives, type Difficulty, type ExerciseModuleType, type SessionFormat } from "@shared/exercises/registry"
import { checkTypedAnswer, type TypedCandidate } from "@shared/learning/answer"
import { estimatePoints, parseEstimate } from "@shared/learning/estimate"
import { applyAnswer, schedulesCard, type CardState, type Scheduler } from "@shared/learning/fsrs"
import { checkOrder, expectedOrder, MATCH_PAIRS, MAX_REPEATS, moduleFor, ORDER_SIZE, OWN_CHOICE_PREFIX, ownChoices, pickChoices, planSession, requeue, shuffle, shuffleUnsorted, TYPE_AFTER_STREAK, type AnswerPreference, type Random } from "@shared/learning/plan"
import { affectsSchedule, MAP_ATTEMPTS, rateAnswer, type SessionMode } from "@shared/learning/rating"
import { SURVIVAL_MAX_ANSWERS, trialCount } from "@shared/learning/score"
import type { SessionUpload, UploadAnswer } from "@shared/learning/upload"
import { itemNumber, itemText, type ContentExercise, type LoadedPack } from "@/lib/content"
import { randomUuid } from "@/lib/uuid"
import { getLocale } from "@/paraglide/runtime.js"

// One learning session in the browser: plan, tasks, answers, local FSRS updates and the upload
// record. Server and client share the rules (src/shared/learning); the server recomputes the
// card states from the answers when the session is stored.

/** map-tap: how long the board shows the last answer before the summary. */
export const MAP_END_PAUSE_MS = 1600

/** map-tap, learn: how long the board shows how the last item ended. */
export const MAP_MARK_MS = 1000

export type SingleModule = Exclude<ExerciseModuleType, "match" | "flashcard" | "map-tap" | "table-tap" | "order">

export type Task =
  /**
   * multiple-choice, type-in or estimate. `choices` are item keys, or "#<property>" for a wrong
   * answer the item brings itself (quiz questions, see ownChoices).
   */
  | { kind: "single"; key: string; module: SingleModule; choices: string[]; /** Asked to be typed, the learner took the choices instead. */ assisted?: boolean }
  | { kind: "match"; keys: string[]; names: string[] }
  /** map-tap on a map, table-tap on the periodic table: tap the item, three tries. */
  | { kind: "map"; key: string; module: "map-tap" | "table-tap" }
  /**
   * order: the items of the board as first shown. `scored` are the ones the session asks; the
   * others only fill the board (a short queue, or the whole order of the planets) and are not rated.
   */
  | { kind: "order"; keys: string[]; scored: string[] }

/** map-tap: how each item asked in this session ended: the try that found it (1–3), 0 not found. */
export type MapResults = Record<string, number>

export interface MapState {
  /** Wrong picks for the current item, in order. */
  misses: string[]
  /**
   * What the board marks. Practice asks every item once, so the marks stay. Learn asks missed items
   * again: a mark that went away for the question would give the answer away, so only the last
   * item is marked, for MAP_MARK_MS.
   */
  results: MapResults
  /**
   * The item just missed three times: it stays marked until the learner picks it, then the next
   * task follows. Its answer is already stored as wrong. The last wrong pick is only flashed.
   */
  revealed: string | null
  wrong: string | null
  /** Changes with every pick, so the board can replay its flash. */
  pickId: number
  /**
   * The last item of the session is answered: the board shows how it ended for a moment
   * (`MAP_END_PAUSE_MS`) before the summary follows. The task stays, picks do nothing.
   */
  ending: boolean
  /** When the learner last stopped zooming or panning; the answer time starts there. */
  zoomedAt: number
}

export interface Feedback {
  correct: boolean
  key: string
  givenKey: string | null
  typo: boolean
  /** Due date after this answer, if it changed the schedule. */
  nextDue: number | null
  /** The item comes back later in this session. */
  again: boolean
  /** estimate: the number typed (NaN for "I don't know") and the points it earned. */
  guess?: number
  points?: number
  /** Survival: the time ran out before an answer. */
  timeout?: boolean
}

export interface MatchFeedback {
  firstTry: number
  total: number
}

export interface OrderFeedback {
  /** The order the learner gave, and the right one. */
  placed: string[]
  expected: string[]
  /** Items of the board in their right place. */
  right: string[]
}

export type Phase = "task" | "feedback" | "done" | "empty"

export interface SessionState {
  id: string
  startedAt: number
  phase: Phase
  task: Task | null
  shownAt: number
  queue: string[]
  answers: UploadAnswer[]
  /** Distinct tasks answered (match pairs each count). */
  done: number
  feedback: Feedback | null
  matchFeedback: MatchFeedback | null
  orderFeedback: OrderFeedback | null
  /** match: pairs found so far, and items that took more than one try. */
  matched: string[]
  missed: string[]
  lastMatchAt: number
  map: MapState
  /** The learner ended the session before its last task. */
  quit: boolean
  /** Survival: lives left (null in other sessions). The session ends when they are gone. */
  lives: number | null
}

export interface SessionSetup {
  pack: LoadedPack
  exercise: ContentExercise
  mode: SessionMode
  preference: AnswerPreference
  cards: Map<string, CardState>
  sched: Scheduler
  random: Random
  difficulty?: Difficulty
  format?: SessionFormat
  /** Asks only these due cards instead of planning over the pack ("Learn now"); choices still come from the whole pack. */
  dueKeys?: readonly string[]
  /** learn: how many new cards the session takes at most (default NEW_CARDS_PER_SESSION). */
  newLimit?: number
  /** Called with the session record after every answer and once at the end. */
  onRecord: (upload: SessionUpload, open: boolean) => void
}

/** Accepted spellings of an item's answer text (name plus aliases). */
export function candidate(pack: LoadedPack, key: string, property: string): TypedCandidate {
  const item = pack.items.get(key)
  return { key, texts: [itemText(item, property), ...(item?.aliases?.[property] ?? [])].filter(Boolean) }
}

export function useLearningSession(setup: SessionSetup) {
  const { pack, exercise, mode, preference, sched, random, onRecord, difficulty, format, newLimit, dueKeys } = setup
  const cards = useRef(new Map(setup.cards))
  const repeats = useRef(new Map<string, number>())
  const modules = exercise.modules.map((m) => m.type)
  const similar = pack.dataset.similar[exercise.answer] ?? pack.dataset.similar[exercise.prompt] ?? []
  const valueOf = (key: string) => itemNumber(pack.items.get(key), exercise.answer)
  const answerText = (key: string) => itemText(pack.items.get(key), exercise.answer)
  const orderSize = Number(exercise.modules.find((m) => m.type === "order")?.config?.size ?? ORDER_SIZE)
  // Typed answers where one letter makes another answer (Roman numerals): no typos.
  const exactTyping = exercise.modules.find((m) => m.type === "type-in")?.config?.exact === true
  const distractors = exercise.modules.find((m) => m.type === "multiple-choice")?.config?.distractors as string[] | undefined
  const estimateConfig = exercise.modules.find((m) => m.type === "estimate")?.config as { value: string; tolerance: string; unit?: string } | undefined
  const estimable = (key: string) => !!estimateConfig && Number.isFinite(itemNumber(pack.items.get(key), estimateConfig.value))
  const lives = survivalLives(format)
  // Survival asks one question at a time.
  const survivalModules = modules.filter((module) => SURVIVAL_MODULES.includes(module))
  const askable = lives !== null && survivalModules.length ? survivalModules : modules

  const choicesFor = (key: string) => (distractors ? ownChoices(key, distractors, random) : pickChoices(key, pack.keys, similar, random, undefined, answerText))

  const makeTask = useCallback(
    (queue: string[]): { task: Task | null; queue: string[] } => {
      if (!queue.length) return { task: null, queue }
      const [key, ...rest] = queue
      const module = moduleFor(askable, lives !== null ? "auto" : preference, cards.current.get(key), estimable(key))
      if (module === "map-tap" || module === "table-tap") return { task: { kind: "map", key, module }, queue: rest }
      if (module === "order") {
        // The board takes the next items of the queue; other items of the pack fill it up.
        const size = Math.min(orderSize, pack.keys.length)
        const scored = [key]
        const left: string[] = []
        for (const next of rest) {
          if (scored.length < size && !scored.includes(next)) scored.push(next)
          else left.push(next)
        }
        const fill = shuffle(
          pack.keys.filter((k) => !scored.includes(k)),
          random,
        ).slice(0, size - scored.length)
        return { task: { kind: "order", keys: shuffleUnsorted([...scored, ...fill], valueOf, random), scored }, queue: left }
      }
      if (module === "match") {
        // A board takes the next items that are not already on it; at least two pairs.
        const keys = [key]
        const left: string[] = []
        for (const next of rest) {
          if (keys.length < MATCH_PAIRS && !keys.includes(next)) keys.push(next)
          else left.push(next)
        }
        if (keys.length >= 2) return { task: { kind: "match", keys: shuffle(keys, random), names: shuffle(keys, random) }, queue: left }
      }
      const single: SingleModule = module === "type-in" || module === "estimate" ? module : "multiple-choice"
      const choices = single === "multiple-choice" ? choicesFor(key) : []
      return { task: { kind: "single", key, module: single, choices }, queue: rest }
    },
    // The setup does not change during a session.
    [],
  )

  // The state lives in a ref and handlers change it directly: answering has side effects (local
  // card states, the outbox) that must run exactly once, which a React state updater does not
  // promise. Each change re-renders.
  const ref = useRef<SessionState | null>(null)
  const [, rerender] = useReducer((n: number) => n + 1, 0)
  if (!ref.current) {
    const now = Date.now()
    // "Estimate" as the answer asks only the items that have a number to estimate (not in timed formats, which ask the pack).
    const items = preference === "estimate" && !format && pack.keys.some(estimable) ? pack.keys.filter(estimable) : pack.keys
    const planned = dueKeys ? [...dueKeys] : planSession({ mode, items, cards: cards.current, now, random, newLimit })
    // A time trial of a large pack asks a random part of it; survival stops at the upload limit.
    const plan =
      format === "time-trial" ? planned.slice(0, trialCount(pack.keys, pack.pack.timeTrialSize)) : lives !== null ? planned.slice(0, SURVIVAL_MAX_ANSWERS) : planned
    const first = makeTask(plan)
    ref.current = {
      id: randomUuid(),
      startedAt: now,
      phase: first.task ? "task" : "empty",
      task: first.task,
      shownAt: now,
      queue: first.queue,
      answers: [],
      done: 0,
      quit: false,
      feedback: null,
      matchFeedback: null,
      orderFeedback: null,
      matched: [],
      missed: [],
      lastMatchAt: now,
      map: { misses: [], results: {}, revealed: null, wrong: null, pickId: 0, ending: false, zoomedAt: now },
      lives,
    }
  }
  const state = ref.current
  const setState = (change: (s: SessionState) => SessionState) => {
    const next = change(ref.current!)
    if (next === ref.current) return
    ref.current = next
    rerender()
  }

  const record = useCallback(
    (answers: UploadAnswer[], startedAt: number, id: string, open: boolean) => {
      if (!answers.length) return
      // A session ends with its last answer, or when it is closed, if that is soon after.
      const last = answers[answers.length - 1].answeredAt
      const finishedAt = open ? last : Math.max(last, Math.min(Date.now(), last + 10 * 60_000))
      onRecord(
        {
          id,
          packId: pack.pack.id,
          mode,
          startedAt,
          finishedAt,
          locale: getLocale(),
          contentVersion: pack.dataset.version,
          utcOffset: -new Date().getTimezoneOffset(),
          ...(difficulty ? { difficulty } : {}),
          ...(format ? { format } : {}),
          answers,
        },
        open,
      )
    },
    [onRecord, pack, mode, difficulty, format],
  )

  /** Stores one answer: rating, local card update, requeue after a mistake. */
  const commit = (
    s: SessionState,
    key: string,
    module: ExerciseModuleType,
    correct: boolean,
    givenKey: string | null,
    durationMs: number,
    typo: boolean,
    at: number,
    attempt?: number,
    assisted?: boolean,
    points?: number,
  ) => {
    // Survival: an answer can never take longer than its question's time.
    const limit = lives !== null ? QUESTION_TIME_LIMIT_MS[module] : undefined
    durationMs = Math.min(durationMs, limit ?? 600_000)
    const rating = rateAnswer(module, { correct, durationMs, typo, difficulty, assisted })
    const answer: UploadAnswer = { itemKey: key, exerciseId: exercise.id, module, correct, rating, givenKey, durationMs, answeredAt: at }
    if (attempt !== undefined) answer.attempt = attempt
    if (points !== undefined) answer.points = points
    const before = cards.current.get(key)
    const affects = schedulesCard(before, { affectsSchedule: affectsSchedule(mode, correct), answeredAt: at })
    const next = applyAnswer(sched, before, { correct, rating, affectsSchedule: affects, answeredAt: at })
    cards.current.set(key, next)
    const count = repeats.current.get(key) ?? 0
    const again = !correct && mode === "learn" && count < MAX_REPEATS
    if (again) repeats.current.set(key, count + 1)
    return { answer, again, nextDue: affects ? next.due : null, queue: again ? requeue(s.queue, key) : s.queue, lives: s.lives === null || correct ? s.lives : s.lives - 1 }
  }

  /** multiple-choice: the picked choice (an item key, or "#<property>" for one of the item's own wrong answers). */
  const choose = (choice: string) => {
    setState((s) => {
      if (s.phase !== "task" || s.task?.kind !== "single" || s.task.module !== "multiple-choice") return s
      const at = Date.now()
      const key = s.task.key
      const correct = choice === key
      // An own wrong answer is no item, so it names none (confusion statistics).
      const givenKey = choice.startsWith(OWN_CHOICE_PREFIX) ? null : choice
      const c = commit(s, key, s.task.module, correct, givenKey, at - s.shownAt, false, at, undefined, s.task.assisted)
      const answers = [...s.answers, c.answer]
      record(answers, s.startedAt, s.id, true)
      return {
        ...s,
        phase: "feedback",
        answers,
        queue: c.queue,
        lives: c.lives,
        done: s.done + 1,
        feedback: { correct, key, givenKey: choice, typo: false, nextDue: c.nextDue, again: c.again },
      }
    })
  }

  /** estimate: the typed number; "" means "I don't know" (no points). */
  const estimate = (input: string) => {
    setState((s) => {
      if (s.phase !== "task" || s.task?.kind !== "single" || s.task.module !== "estimate" || !estimateConfig) return s
      const at = Date.now()
      const key = s.task.key
      const item = pack.items.get(key)
      const guess = input.trim() ? parseEstimate(input, getLocale()) : Number.NaN
      if (input.trim() && Number.isNaN(guess)) return s
      const points = estimatePoints(guess, itemNumber(item, estimateConfig.value), itemNumber(item, estimateConfig.tolerance))
      const correct = points === 1
      const c = commit(s, key, "estimate", correct, null, at - s.shownAt, false, at, undefined, undefined, points)
      const answers = [...s.answers, c.answer]
      record(answers, s.startedAt, s.id, true)
      return {
        ...s,
        phase: "feedback",
        answers,
        queue: c.queue,
        lives: c.lives,
        done: s.done + 1,
        feedback: { correct, key, givenKey: null, typo: false, nextDue: c.nextDue, again: c.again, guess, points },
      }
    })
  }

  /** Survival: the time of the question ran out; it counts as wrong. */
  const timeout = () => {
    setState((s) => {
      if (s.phase !== "task" || s.lives === null) return s
      const at = Date.now()
      if (s.task?.kind === "map") {
        // The item is shown and has to be tapped before the next one, as after a miss.
        if (s.map.revealed || s.map.ending) return s
        const { key, module } = s.task
        const c = commit(s, key, module, false, s.map.misses[0] ?? null, QUESTION_TIME_LIMIT_MS[module] ?? at - s.shownAt, false, at, 0)
        const answers = [...s.answers, c.answer]
        record(answers, s.startedAt, s.id, true)
        const map: MapState = { ...s.map, pickId: s.map.pickId + 1, wrong: null, revealed: key, results: { ...s.map.results, [key]: 0 } }
        return { ...s, answers, queue: c.queue, lives: c.lives, done: s.done + 1, map }
      }
      if (s.task?.kind !== "single") return s
      const { key, module } = s.task
      const limit = QUESTION_TIME_LIMIT_MS[module] ?? at - s.shownAt
      const c = commit(s, key, module, false, null, limit, false, at, undefined, undefined, module === "estimate" ? 0 : undefined)
      const answers = [...s.answers, c.answer]
      record(answers, s.startedAt, s.id, true)
      return {
        ...s,
        phase: "feedback",
        answers,
        queue: c.queue,
        lives: c.lives,
        done: s.done + 1,
        feedback: { correct: false, key, givenKey: null, typo: false, nextDue: c.nextDue, again: c.again, timeout: true, ...(module === "estimate" ? { guess: Number.NaN, points: 0 } : {}) },
      }
    })
  }

  /** type-in: the typed text; "" means "I don't know". */
  const type = (input: string) => {
    setState((s) => {
      if (s.phase !== "task" || s.task?.kind !== "single") return s
      const at = Date.now()
      const key = s.task.key
      const result = checkTypedAnswer(
        input,
        candidate(pack, key, exercise.answer),
        pack.keys.map((k) => candidate(pack, k, exercise.answer)),
        exactTyping,
      )
      const c = commit(s, key, "type-in", result.correct, result.matchedKey, at - s.shownAt, result.typo, at)
      const answers = [...s.answers, c.answer]
      record(answers, s.startedAt, s.id, true)
      return {
        ...s,
        phase: "feedback",
        answers,
        queue: c.queue,
        lives: c.lives,
        done: s.done + 1,
        feedback: { correct: result.correct, key, givenKey: result.matchedKey, typo: result.typo, nextDue: c.nextDue, again: c.again },
      }
    })
  }

  /** type-in: asks the same card with four choices instead. A right answer then counts as Hard, so the card comes back sooner. */
  const canShowChoices = lives === null && modules.includes("multiple-choice")
  const showChoices = () => {
    setState((s) => {
      if (!canShowChoices || s.phase !== "task" || s.task?.kind !== "single" || s.task.module !== "type-in") return s
      return { ...s, task: { ...s.task, module: "multiple-choice", choices: choicesFor(s.task.key), assisted: true } }
    })
  }

  /**
   * How far the card on screen is from being typed: right answers in a row so far. Null where the
   * answer does not change with them (a fixed answer, or an exercise that cannot do both).
   */
  const streakOf = (task: Task | null) => {
    if (task?.kind !== "single" || preference !== "auto" || !canShowChoices || !modules.includes("type-in") || estimable(task.key)) return null
    const right = cards.current.get(task.key)?.streak ?? 0
    // A card shown with choices on request is known well enough to type.
    return task.module === "multiple-choice" && right >= TYPE_AFTER_STREAK ? null : right
  }
  const streak = state.phase === "task" ? streakOf(state.task) : null

  /** match: one attempt to pair a prompt item with an answer; returns whether it fits. */
  const pair = (promptKey: string, answerKey: string): boolean => {
    const fits = promptKey === answerKey
    setState((s) => {
      if (s.phase !== "task" || s.task?.kind !== "match" || s.matched.includes(promptKey)) return s
      if (!fits) return s.missed.includes(promptKey) ? s : { ...s, missed: [...s.missed, promptKey] }
      const at = Date.now()
      const missed = s.missed.includes(promptKey)
      const c = commit(s, promptKey, "match", !missed, missed ? null : promptKey, at - s.lastMatchAt, false, at)
      const answers = [...s.answers, c.answer]
      const matched = [...s.matched, promptKey]
      const finished = matched.length === s.task.keys.length
      record(answers, s.startedAt, s.id, true)
      return {
        ...s,
        answers,
        matched,
        queue: c.queue,
        done: s.done + 1,
        lastMatchAt: at,
        phase: finished ? "feedback" : "task",
        matchFeedback: finished ? { firstTry: s.task.keys.length - s.missed.length, total: s.task.keys.length } : null,
      }
    })
    return fits
  }

  /** order: the learner's order of the board, first to last. */
  const arrange = (placed: string[]) => {
    setState((s) => {
      if (s.phase !== "task" || s.task?.kind !== "order" || placed.length !== s.task.keys.length) return s
      const at = Date.now()
      const fits = checkOrder(placed, valueOf)
      const expected = expectedOrder(placed, valueOf)
      // The board took this long; each item gets its share.
      const share = Math.round((at - s.shownAt) / placed.length)
      let { queue } = s
      const answers = [...s.answers]
      for (const key of s.task.scored) {
        const correct = fits.get(key) === true
        // What sits where this item belongs, for the mix-ups.
        const given = placed[expected.indexOf(key)]
        const c = commit({ ...s, queue }, key, "order", correct, correct ? key : (given ?? null), share, false, at)
        answers.push(c.answer)
        queue = c.queue
      }
      record(answers, s.startedAt, s.id, true)
      return {
        ...s,
        phase: "feedback",
        answers,
        queue,
        done: s.done + s.task.scored.length,
        orderFeedback: { placed, expected, right: placed.filter((key) => fits.get(key)) },
      }
    })
  }

  /**
   * map-tap: the learner picked a country. A right pick ends the item and the next one follows at
   * once (no feedback step, as in the GeoGuessr quiz). The third miss stores the item as wrong and
   * marks it on the board; the learner has to pick it before the next one follows, and any other
   * pick does nothing until then.
   */
  const pick = (givenKey: string) => {
    setState((s) => {
      if (s.phase !== "task" || s.task?.kind !== "map" || s.map.ending) return s
      const at = Date.now()
      if (s.map.revealed) return givenKey === s.map.revealed ? advanceMap(s, s.answers, at) : s
      const key = s.task.key
      const map: MapState = { ...s.map, pickId: s.map.pickId + 1, revealed: null, wrong: null }
      if (givenKey !== key) {
        map.misses = [...s.map.misses, givenKey]
        map.wrong = givenKey
        // Survival: the first tap counts, a miss shows the item at once.
        if (map.misses.length < (lives !== null ? 1 : MAP_ATTEMPTS)) return { ...s, map }
      }
      const found = givenKey === key
      const attempt = found ? map.misses.length + 1 : 0
      const c = commit(s, key, s.task.module, attempt === 1, map.misses[0] ?? null, at - Math.max(s.shownAt, s.map.zoomedAt), false, at, attempt)
      const answers = [...s.answers, c.answer]
      record(answers, s.startedAt, s.id, true)
      map.results = mode === "learn" ? { [key]: attempt } : { ...s.map.results, [key]: attempt }
      const answered = { ...s, queue: c.queue, lives: c.lives, done: s.done + 1, map }
      if (found) return advanceMap(answered, answers, at)
      // Missed three times: the tries stay used up until the learner picks the item.
      map.revealed = key
      return { ...answered, answers }
    })
  }

  /**
   * map-tap: the next task after an answered item. After the last one the board first shows how
   * it ended, so the summary does not hide the last answer; `finishMap` follows after a pause.
   */
  const advanceMap = (s: SessionState, answers: UploadAnswer[], at: number): SessionState => {
    const map: MapState = { ...s.map, pickId: s.map.pickId + 1, misses: [], revealed: null, wrong: null }
    // Survival ends with the last life.
    const following = s.lives === 0 ? { task: null, queue: s.queue } : makeTask(s.queue)
    if (!following.task) return { ...s, queue: following.queue, answers, map: { ...map, ending: true } }
    return { ...s, task: following.task, queue: following.queue, answers, shownAt: at, map }
  }

  const finishMap = () => {
    setState((s) => {
      if (s.phase !== "task" || !s.map.ending) return s
      record(s.answers, s.startedAt, s.id, false)
      return { ...s, phase: "done", task: null, map: { ...s.map, ending: false } }
    })
  }
  const ending = state.phase === "task" && state.map.ending
  useEffect(() => {
    if (!ending) return
    const timer = setTimeout(finishMap, MAP_END_PAUSE_MS)
    return () => clearTimeout(timer)
  }, [ending])

  const { map } = state
  const fading = mode === "learn" && state.phase === "task" && !map.ending && !map.revealed && Object.keys(map.results).length > 0
  useEffect(() => {
    if (!fading) return
    const timer = setTimeout(() => setState((s) => (s.map.ending || s.map.revealed ? s : { ...s, map: { ...s.map, results: {} } })), MAP_MARK_MS)
    return () => clearTimeout(timer)
    // Every pick starts it again.
  }, [fading, map.pickId])

  /** map-tap: zooming or panning ended; the answer time runs from here. */
  const zoomed = () => {
    if (ref.current?.phase === "task") ref.current = { ...ref.current, map: { ...ref.current.map, zoomedAt: Date.now() } }
  }

  const next = () => {
    setState((s) => {
      if (s.phase !== "feedback") return s
      // Survival ends with the last life.
      const { task, queue } = s.lives === 0 ? { task: null, queue: s.queue } : makeTask(s.queue)
      if (!task) {
        record(s.answers, s.startedAt, s.id, false)
        return { ...s, phase: "done", task: null, queue, feedback: null, matchFeedback: null, orderFeedback: null }
      }
      const now = Date.now()
      return { ...s, phase: "task", task, queue, shownAt: now, lastMatchAt: now, feedback: null, matchFeedback: null, orderFeedback: null, matched: [], missed: [] }
    })
  }

  /** Ends the session early; the answers so far are kept. */
  const quit = () => {
    setState((s) => {
      if (s.phase === "done" || s.phase === "empty") return s
      record(s.answers, s.startedAt, s.id, false)
      return { ...s, phase: "done", quit: true, task: null, feedback: null }
    })
  }

  /** The page goes away: a running session is stored as it stands, without re-rendering. */
  const close = () => {
    const s = ref.current!
    if (s.phase === "task" || s.phase === "feedback") record(s.answers, s.startedAt, s.id, false)
  }

  // A map item waiting for its click after the third miss is already answered.
  const open = (task: Task) => (task.kind === "match" ? task.keys.length - state.matched.length : task.kind === "order" ? task.scored.length : task.kind === "map" && (state.map.revealed || state.map.ending) ? 0 : 1)
  const remaining = state.queue.length + (state.task && state.phase === "task" ? open(state.task) : state.task?.kind === "match" ? open(state.task) : 0)
  const timeLimit = lives !== null && (state.task?.kind === "single" || state.task?.kind === "map") ? (QUESTION_TIME_LIMIT_MS[state.task.module] ?? null) : null
  return { state, streak, canShowChoices, showChoices, choose, estimate, timeout, type, pair, arrange, pick, zoomed, next, quit, close, total: state.done + remaining, cards: cards.current, lives, timeLimit }
}
