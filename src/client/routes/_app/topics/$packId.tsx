import { useId, useState, type ReactNode } from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import {
  HeartIcon,
  PinIcon,
  PlayIcon,
  RepeatIcon,
  TimerIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react"
import { DIFFICULTIES, isExerciseModuleType, MODULES_WITH_DIFFICULTY, QUESTION_TIME_LIMIT_MS, SURVIVAL_MODULES, type Difficulty } from "@shared/exercises/registry"
import { isDue, progressLevel, retrievability, type CardState, type ProgressLevel } from "@shared/learning/fsrs"
import { NEW_CARD_CHOICES, type AnswerPreference, type NewCardChoice } from "@shared/learning/plan"
import { gemTier } from "@shared/awards"
import { NotFoundContent } from "@/components/layout/not-found"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Gem, gemName } from "@/components/awards/gem"
import { Flag } from "@/components/learn/flag"
import {
  answerText,
  answerTitle,
  clock,
  collectionIcon,
  collectionTitle,
  difficultyTitle,
  exerciseText,
  exerciseTitle,
  levelTitle,
  relativeTime,
} from "@/components/learn/labels"
import { useBests } from "@/lib/learning/bests"
import { itemAspect, itemText, localized, pictureProperty, usePack } from "@/lib/content"
import { useCardStates, useScheduler } from "@/lib/learning/progress"
import { usePackSettings } from "@/lib/learning/pack-settings"
import { usePins } from "@/lib/learning/pins"
import { useLearnToday } from "@/lib/learning/selection"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { ScrollArea } from "@/components/ui/scroll-area"

// A topic (pack): the exercises to learn, how to answer, and the games, all on one page without a
// start dialog. Answer and difficulty are kept per topic (pack-settings.ts) and hold in "Learn now"
// too. Below follow the best time trial and the cards of one exercise.
// /topics/<pack>?exercise=flag-to-name&answer=type-in preselects the exercise of the games and the
// answer of this visit.
export const Route = createFileRoute("/_app/topics/$packId")({
  staticData: { title: m.nav_topics },
  validateSearch: (search: Record<string, unknown>): { exercise?: string; answer?: AnswerPreference } => ({
    exercise: typeof search.exercise === "string" ? search.exercise : undefined,
    answer: search.answer === "auto" || (typeof search.answer === "string" && isExerciseModuleType(search.answer)) ? (search.answer as AnswerPreference) : undefined,
  }),
  component: TopicRoute,
})

type Filter = "all" | "due" | "learning" | "new"

const levelDot: Record<ProgressLevel, string> = {
  new: "bg-level-new",
  learning: "bg-level-learning",
  consolidated: "bg-level-consolidated",
  mastered: "bg-level-mastered",
}

/** Every topic starts afresh: the exercise and answer picked in one do not carry over to the next. */
function TopicRoute() {
  const { packId } = Route.useParams()
  return <TopicPage key={packId} packId={packId} />
}

function TopicPage({ packId }: { packId: string }) {
  const pack = usePack(packId)
  const states = useCardStates(pack.data?.pack.dataset, (id) => pack.data?.index.packs.find((p) => p.id === id)?.dataset)
  const sched = useScheduler()
  const search = Route.useSearch()
  const [exerciseId, setExerciseId] = useState<string | null>(search.exercise ?? null)
  // The answer the address asks for, until the learner picks one.
  const [visitAnswer, setVisitAnswer] = useState(search.answer)
  const [filter, setFilter] = useState<Filter>("all")
  const [newCards, setNewCards] = useNewCardChoice()
  const settings = usePackSettings()
  const bests = useBests(packId, states.userId)

  if (pack.notFound) return <NotFoundContent className="mx-auto py-12 md:py-20" />
  if (!pack.data) return <p className="text-sm text-muted-foreground" role="status">{m.session_loading()}</p>

  const { pack: info, keys, items } = pack.data
  const exercise = info.exercises.find((e) => e.id === exerciseId) ?? info.exercises[0]
  const modules = exercise.modules.map((module) => module.type)
  // Every answer some exercise of the pack leaves open; the others have only one.
  const open = new Set(info.exercises.flatMap((e) => (e.modules.length > 1 ? e.modules.map((module) => module.type) : [])))
  const answers = ANSWERS.filter((id) => id === "auto" || open.has(id))
  const wanted = visitAnswer ?? settings.of(packId).answer ?? "auto"
  const answer = answers.includes(wanted) ? wanted : "auto"
  const difficulty = settings.of(packId).difficulty ?? "normal"
  const packLeveled = info.exercises.some((e) => e.modules.some((module) => MODULES_WITH_DIFFICULTY.includes(module.type)))
  const cards = states.cards.get(exercise.id) ?? new Map<string, CardState>()
  const now = Date.now()
  const dataset = pack.data.dataset
  const picture = pictureProperty(dataset)
  // A column for the flags' official proportions, only in packs that ask about the picture (flags,
  // not the countries on the map or their capitals).
  const flagPack = !!picture && info.exercises.some((e) => e.prompt === picture || e.answer === picture)
  const showAspect = flagPack && keys.some((key) => itemAspect(dataset, items.get(key)))
  const rows = keys.map((key) => {
    const card = cards.get(key)
    return {
      key,
      name: itemText(items.get(key), "name"),
      flag: picture ? itemText(items.get(key), picture) : "",
      aspect: flagPack ? itemAspect(dataset, items.get(key)) : "",
      card,
      level: sched ? progressLevel(sched, card, now) : ("new" as ProgressLevel),
      recall: sched && card ? retrievability(sched, card, now) : null,
      due: isDue(card, now),
    }
  })
  const count = (level: ProgressLevel) => rows.filter((row) => row.level === level).length
  const dueCount = rows.filter((row) => row.due).length
  const newCount = count("new")
  const shown = rows
    .filter((row) => filter === "all" || (filter === "due" ? row.due : filter === "new" ? row.level === "new" : row.level === "learning"))
    .sort((a, b) => (a.recall ?? 2) - (b.recall ?? 2))
  // Modules with levels (the map) offer a difficulty; every exercise has a time trial whose best
  // run earns a gem per difficulty.
  const leveled = modules.some((module) => MODULES_WITH_DIFFICULTY.includes(module))
  const bestOf = (level: string) => bests.data?.find((b) => b.exerciseId === exercise.id && b.format === "time-trial" && b.difficulty === level)
  const Icon = collectionIcon(info.collection)
  const survival = modules.some((module) => SURVIVAL_MODULES.includes(module))
  const trialSize = info.timeTrialSize && info.timeTrialSize < rows.length ? info.timeTrialSize : undefined
  // The session reads the settings itself; only an answer from the address has to travel along.
  const base = { ...(visitAnswer && answers.includes(visitAnswer) ? { answer: visitAnswer } : {}) }
  const game = { ...base, exercise: exercise.id }

  return (
    <div className="flex flex-col gap-[26px]">
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 items-center gap-4">
          <span className="inline-flex size-14 flex-none items-center justify-center rounded-[14px] border border-brand-line bg-brand-soft text-brand-text max-md:size-11 max-md:rounded-xl">
            <Icon aria-hidden="true" className="size-[26px] max-md:size-[22px]" />
          </span>
          <div className="flex min-w-0 flex-col gap-1">
            <h1 className="text-[28px] font-semibold tracking-[-0.03em] max-md:text-xl">{localized(info.title)}</h1>
            <span className="text-sm text-muted-foreground max-md:text-[13px]">
              {m.pack_items({ count: info.itemCount })} · {collectionTitle(info.collection)}
            </span>
          </div>
        </div>
        <PackActions packId={packId} title={localized(info.title)} />
      </div>

      {!states.userId && <p className="text-[13px] text-muted-foreground">{m.guest_note()}</p>}
      {(states.error || settings.error) && <p className="text-[13px] text-warning">{m.progress_error()}</p>}

      <div className="grid gap-x-7 gap-y-[26px] lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
        <Section title={m.pack_learn_section()}>
          {info.exercises.map((e) => {
            const own = states.cards.get(e.id) ?? new Map<string, CardState>()
            return (
              <ExerciseCard
                key={e.id}
                packId={packId}
                exerciseId={e.id}
                search={base}
                newCards={newCards}
                ready={states.ready}
                due={keys.filter((key) => isDue(own.get(key), now)).length}
                fresh={keys.filter((key) => (own.get(key)?.state ?? 0) === 0).length}
              />
            )
          })}
        </Section>

        <div className="flex flex-col gap-[26px]">
          {answers.length > 1 && (
            <Section title={m.pack_settings_answer()}>
              <Choices
                label={m.pack_settings_answer()}
                value={answer}
                options={answers.map((id) => ({ id, title: answerTitle(id), testId: `answer-${id}` }))}
                onChange={(id) => {
                  setVisitAnswer(undefined)
                  settings.change(packId, { answer: id })
                }}
                hint={`${answer === "auto" && open.has("estimate") ? m.answer_auto_estimate_text() : answerText(answer)} ${m.pack_settings_hint()}`}
              />
            </Section>
          )}
          {packLeveled && (
            <Section title={m.difficulty_heading()}>
              <Choices
                label={m.difficulty_heading()}
                value={difficulty}
                options={DIFFICULTIES.map((id) => ({ id, title: difficultyTitle(id), testId: `difficulty-${id}` }))}
                onChange={(id) => settings.change(packId, { difficulty: id })}
                hint={`${{ easy: m.difficulty_easy_text, normal: m.difficulty_normal_text, hard: m.difficulty_hard_text }[difficulty]()} ${m.pack_settings_hint()}`}
              />
            </Section>
          )}
          <Section title={m.pack_settings_new()}>
            <Choices
              label={m.pack_settings_new()}
              value={String(newCards)}
              options={NEW_CARD_CHOICES.map((choice) => ({ id: String(choice), title: choice === "all" ? m.mode_new_all() : String(choice), testId: `new-cards-${choice}` }))}
              onChange={(id) => setNewCards(id === "all" ? "all" : (Number(id) as NewCardChoice))}
            />
          </Section>
        </div>
      </div>

      <Section title={m.pack_play_section()}>
        {info.exercises.length > 1 && (
          <Chips label={m.exercise_heading()} value={exercise.id} options={info.exercises.map((e) => ({ id: e.id, title: exerciseTitle(e.id), testId: `play-${e.id}` }))} onChange={setExerciseId} />
        )}
        <div className="grid gap-2.5 md:grid-cols-3">
          <GameCard icon={TimerIcon} title={m.pack_time_trial()} text={trialSize ? m.start_trial_sample({ count: trialSize }) : m.pack_trial_text()}>
            <Link to="/learn/$packId" params={{ packId }} search={{ ...game, format: "time-trial" }} className={gameLink} data-testid="start-time-trial">
              {m.mode_trial_start()}
            </Link>
          </GameCard>
          {survival && (
            <GameCard icon={HeartIcon} title={m.mode_survival_title()} text={m.pack_survival_text({ seconds: String(QUESTION_TIME_LIMIT_MS["multiple-choice"]! / 1000) })}>
              {SURVIVAL_LIVES.map((lives) => (
                <Link key={lives} to="/learn/$packId" params={{ packId }} search={{ ...game, format: `survival-${lives}` }} className={gameLink} data-testid={`start-survival-${lives}`}>
                  {m.pack_survival_lives({ lives })}
                </Link>
              ))}
            </GameCard>
          )}
          <GameCard icon={RepeatIcon} title={m.pack_practice_all()} text={m.pack_all_through_text()}>
            <Link to="/learn/$packId" params={{ packId }} search={{ ...game, mode: "practice" }} className={gameLink} data-testid="start-practice">
              {m.pack_all_through({ count: rows.length })}
            </Link>
          </GameCard>
        </div>
        {states.userId && <BestCard leveled={leveled} bestOf={bestOf} />}
      </Section>

      <section className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="text-[17px] font-semibold">
            {m.pack_cards()}
            {info.exercises.length > 1 && <span className="font-normal text-muted-foreground"> · {exerciseTitle(exercise.id)}</span>}
          </h2>
          <div role="tablist" aria-label={m.pack_filter()} className="flex max-w-full gap-0.5 overflow-x-auto rounded-[10px] bg-secondary p-[3px] text-[13px]">
            {(
              [
                ["all", m.filter_all({ count: rows.length })],
                ["due", m.filter_due({ count: dueCount })],
                ["learning", m.filter_learning({ count: count("learning") })],
                ["new", m.filter_new({ count: newCount })],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={filter === id}
                onClick={() => setFilter(id)}
                className={cn("h-[30px] cursor-pointer rounded-lg px-3 whitespace-nowrap", filter === id ? "bg-card text-foreground shadow-card" : "text-muted-foreground")}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <ProgressBar
          counts={{ mastered: count("mastered"), consolidated: count("consolidated"), learning: count("learning"), new: newCount }}
          total={rows.length}
          ready={states.ready}
        />
        <ScrollArea orientation="horizontal" className="rounded-[14px] border bg-card shadow-card">
          <table className="w-full min-w-[560px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="border-b px-4 py-3 font-medium">{m.col_item()}</th>
                {showAspect && <th scope="col" className="border-b px-4 py-3 font-medium">{m.aspect_ratio_label()}</th>}
                <th scope="col" className="border-b px-4 py-3 font-medium">{m.col_status()}</th>
                <th scope="col" className="border-b px-4 py-3 font-medium">{m.col_next()}</th>
                <th scope="col" className="border-b px-4 py-3 font-medium">{m.col_recall()}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((row) => (
                <tr key={row.key} className="[&:not(:last-child)>*]:border-b">
                  <th scope="row" className="px-4 py-2.5 text-left font-medium">
                    <span className="flex items-center gap-3">
                      {row.flag && <Flag src={row.flag} label="" className="h-6 rounded-[4px]" />}
                      {row.name}
                    </span>
                  </th>
                  {showAspect && <td className="px-4 py-2.5 font-mono text-[13px] text-muted-foreground">{row.aspect || "–"}</td>}
                  <td className="px-4 py-2.5">
                    <span className="inline-flex items-center gap-1.5 text-[13px] text-muted-foreground">
                      <span aria-hidden="true" className={cn("size-2 rounded-full", levelDot[row.level])} />
                      {levelTitle(row.level)}
                    </span>
                  </td>
                  <td className="px-4 py-2.5 text-[13px] text-muted-foreground">{row.card && row.card.state !== 0 ? relativeTime(row.card.due, now) : "–"}</td>
                  <td className="px-4 py-2.5">
                    {row.recall === null ? (
                      <span className="text-[13px] text-muted-foreground">–</span>
                    ) : (
                      <span className="flex items-center gap-2.5">
                        <span className="h-1.5 w-20 overflow-hidden rounded-full bg-secondary">
                          <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round(row.recall * 100)}%` }} />
                        </span>
                        <span className="font-mono text-xs text-muted-foreground">{Math.round(row.recall * 100)}%</span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {!shown.length && (
                <tr>
                  <td colSpan={showAspect ? 5 : 4} className="px-4 py-6 text-center text-[13px] text-muted-foreground">
                    {m.no_cards_match()}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </ScrollArea>
      </section>

    </div>
  )
}

/**
 * The two switches of a topic, next to its title: pinned to the sidebar (the same pins as the
 * topics search) and part of "Learn now". Each shows its state by a filled icon on the accent
 * surface; the tooltip says what a press does and, for Learn now, why it is on.
 */
function PackActions({ packId, title }: { packId: string; title: string }) {
  const pins = usePins()
  const learnToday = useLearnToday()
  const pinned = pins.has(packId)
  const inToday = learnToday.has(packId)
  return (
    <div className="flex flex-none items-center gap-2">
      <ToggleAction
        icon={PinIcon}
        active={pinned}
        disabled={!pins.ready}
        onToggle={() => pins.setPinned(packId, !pinned)}
        label={pinned ? m.topics_unpin({ topic: title }) : m.topics_pin({ topic: title })}
        testId="pack-pin"
      />
      <ToggleAction
        icon={ZapIcon}
        active={inToday}
        disabled={!learnToday.ready}
        onToggle={() => learnToday.setIncluded(packId, !inToday)}
        label={inToday ? m.pack_learn_today_remove() : m.pack_learn_today_add()}
        hint={inToday ? (learnToday.byStart(packId) ? m.pack_learn_today_started() : m.pack_learn_today_on()) : m.pack_learn_today_off()}
        testId="pack-learn-today"
      />
    </div>
  )
}

function ToggleAction({
  icon: Icon,
  active,
  disabled,
  onToggle,
  label,
  hint,
  testId,
}: {
  icon: LucideIcon
  active: boolean
  disabled: boolean
  onToggle: () => void
  label: string
  hint?: string
  testId: string
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            aria-pressed={active}
            aria-label={label}
            disabled={disabled}
            onClick={onToggle}
            className={cn(
              "size-10 rounded-[10px] max-md:size-9",
              active
                ? "border-brand-line bg-brand-soft text-brand-text hover:bg-brand-soft hover:text-brand-text dark:border-brand-line dark:bg-brand-soft dark:hover:bg-brand-soft"
                : "bg-transparent text-muted-foreground dark:bg-transparent",
            )}
            data-testid={testId}
          />
        }
      >
        <Icon aria-hidden="true" className={cn("size-[18px]", active && "fill-current")} />
      </TooltipTrigger>
      <TooltipContent side="bottom" className="flex-col items-start gap-0.5">
        <span className="font-medium">{label}</span>
        {hint && <span className="opacity-80">{hint}</span>}
      </TooltipContent>
    </Tooltip>
  )
}

const LEVELS = ["mastered", "consolidated", "learning", "new"] as const

/** How the cards spread over the four levels, as one bar with a legend. */
function ProgressBar({ counts, total, ready }: { counts: Record<ProgressLevel, number>; total: number; ready: boolean }) {
  return (
    <div className="flex flex-col gap-2.5">
      <div role="img" aria-label={m.pack_progress()} className="flex h-2 overflow-hidden rounded-full bg-secondary">
        {ready && total > 0 && LEVELS.map((level) => <span key={level} className={levelDot[level]} style={{ width: `${(counts[level] / total) * 100}%` }} />)}
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        {LEVELS.map((level) => (
          <span key={level} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={cn("size-[7px] rounded-full", levelDot[level])} />
            {levelTitle(level)}
            <span className="font-mono text-foreground" data-testid={`level-${level}`}>
              {ready ? counts[level] : "–"}
            </span>
          </span>
        ))}
      </div>
    </div>
  )
}

type Best = NonNullable<ReturnType<typeof useBests>["data"]>[number]

const formatBest = (best: Best) => `${new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(best.scorePercent)} % · ${clock(best.timeMs)}`

/** The best time trial, per difficulty where the exercise has levels. */
function BestCard({ leveled, bestOf }: { leveled: boolean; bestOf: (level: string) => Best | undefined }) {
  const runs = (leveled ? DIFFICULTIES : [""]).map((level) => ({ level, best: bestOf(level) }))
  const top = runs.reduce<Best | undefined>((acc, run) => (run.best && (!acc || run.best.scorePercent > acc.scorePercent) ? run.best : acc), undefined)
  const topTier = gemTier(top?.scorePercent ?? 0)
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border bg-card px-4 py-3.5">
      {leveled ? (
        <span className="flex items-center gap-1" data-testid="pack-gems">
          {DIFFICULTIES.map((level) => {
            const tier = gemTier(bestOf(level)?.scorePercent ?? 0)
            return <Gem key={level} tier={tier} size={22} label={`${difficultyTitle(level)}: ${gemName(tier)}`} />
          })}
        </span>
      ) : (
        <Gem tier={topTier} size={26} />
      )}
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted-foreground">
          {m.pack_best()} · {m.pack_time_trial()}
        </div>
        <div className="font-mono text-[15px] font-medium" data-testid="pack-best">
          {!top
            ? m.pack_best_none()
            : leveled
              ? runs
                  .filter((run) => run.best)
                  .map((run) => `${difficultyTitle(run.level as Difficulty)} ${formatBest(run.best!)}`)
                  .join(" · ")
              : formatBest(top)}
        </div>
      </div>
      <span className="max-w-48 text-right text-xs text-muted-foreground max-sm:max-w-none max-sm:basis-full max-sm:text-left">
        {!top ? m.pack_best_first_gem() : topTier < 5 ? m.pack_best_next_gem({ gem: gemName(topTier) }) : gemName(topTier)}
      </span>
    </div>
  )
}

/** The answers a learner can choose, in this order. The others belong to exercises with one way only. */
const ANSWERS: readonly AnswerPreference[] = ["auto", "multiple-choice", "type-in", "match", "estimate"]

/** Lives a survival run can start with. */
const SURVIVAL_LIVES = [3, 5] as const

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {children}
    </section>
  )
}

/** One exercise: a press learns what is due and new, or runs through all cards when nothing is. */
function ExerciseCard(props: { packId: string; exerciseId: string; search: { answer?: AnswerPreference }; newCards: NewCardChoice; ready: boolean; due: number; fresh: number }) {
  const { due, fresh } = props
  const learns = !props.ready || due + fresh > 0
  return (
    <Link
      to="/learn/$packId"
      params={{ packId: props.packId }}
      search={{ exercise: props.exerciseId, ...props.search, ...(learns ? { newCards: props.newCards } : { mode: "practice" as const }) }}
      className={cn(
        "group flex min-h-[76px] items-center gap-3 rounded-[14px] border bg-card py-3 pr-3.5 pl-4 shadow-card transition-colors hover:border-brand-line",
        due > 0 && "border-brand-line",
      )}
      data-testid={`exercise-${props.exerciseId}`}
    >
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong className="text-base font-semibold">{exerciseTitle(props.exerciseId)}</strong>
        <span className="text-[13px] leading-[1.4] text-muted-foreground">{exerciseText(props.exerciseId)}</span>
      </span>
      <span className="flex flex-none flex-col items-end text-[13px] whitespace-nowrap text-muted-foreground">
        {props.ready && due > 0 && <span className="font-semibold text-brand-text">{m.learn_due({ count: due })}</span>}
        {props.ready && fresh > 0 && <span>{m.learn_new({ count: fresh })}</span>}
        {!learns && <span>{m.pack_exercise_done()}</span>}
      </span>
      <span
        aria-hidden="true"
        className={cn("inline-flex size-11 flex-none items-center justify-center rounded-full", due > 0 ? "bg-primary text-primary-foreground" : "bg-secondary text-foreground group-hover:bg-brand-soft")}
      >
        {learns ? <PlayIcon className="size-[18px] fill-current" /> : <RepeatIcon className="size-[18px]" />}
      </span>
    </Link>
  )
}

const gameLink =
  "inline-flex h-11 flex-1 items-center justify-center rounded-[10px] border bg-background px-3 text-sm font-semibold whitespace-nowrap transition-colors hover:border-brand-line hover:bg-brand-soft"

function GameCard({ icon: Icon, title, text, children }: { icon: LucideIcon; title: string; text: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border bg-card p-4 shadow-card">
      <div className="flex flex-1 items-start gap-3">
        <Icon aria-hidden="true" className="mt-px size-5 flex-none text-brand-text" />
        <div className="flex flex-col gap-0.5">
          <h3 className="text-[15px] font-semibold">{title}</h3>
          <p className="text-[13px] leading-[1.4] text-muted-foreground">{text}</p>
        </div>
      </div>
      <div className="flex gap-2">{children}</div>
    </div>
  )
}

/** A few options side by side, one of them on. */
function Choices<T extends string>(props: { label: string; value: T; options: { id: T; title: string; testId: string }[]; onChange: (id: T) => void; hint?: string }) {
  return (
    <>
      <div role="radiogroup" aria-label={props.label} className="flex gap-[3px] rounded-xl bg-secondary p-[3px]">
        {props.options.map((option) => {
          const selected = option.id === props.value
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => props.onChange(option.id)}
              data-testid={option.testId}
              className={cn(
                "h-11 min-w-0 flex-auto cursor-pointer rounded-[10px] px-1.5 text-[13px] font-medium whitespace-nowrap sm:text-sm",
                selected ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {option.title}
            </button>
          )
        })}
      </div>
      {props.hint && <p className="text-[13px] leading-[1.45] text-muted-foreground">{props.hint}</p>}
    </>
  )
}

function Chips(props: {
  label: string
  value: string
  options: { id: string; title: string; testId?: string }[]
  onChange: (id: string) => void
  hint?: string
}) {
  const id = useId()
  return (
    <div className="flex flex-col gap-2">
      <span id={id} className="text-xs font-semibold text-muted-foreground">
        {props.label}
      </span>
      <div role="radiogroup" aria-labelledby={id} className="flex flex-wrap gap-2">
        {props.options.map((option) => {
          const selected = option.id === props.value
          return (
            <button
              key={option.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => props.onChange(option.id)}
              data-testid={option.testId}
              className={cn(
                "h-9 cursor-pointer rounded-full border px-3.5 text-[13px] max-md:h-11",
                selected ? "border-brand-line bg-brand-soft font-semibold text-foreground" : "font-medium text-muted-foreground hover:text-foreground",
              )}
            >
              {option.title}
            </button>
          )
        })}
      </div>
      {props.hint && <span className="text-xs text-muted-foreground">{props.hint}</span>}
    </div>
  )
}

const NEW_CARDS_KEY = "skylearn-new-cards"

/** The learner's pick for new cards per learn session, kept on this device. */
function useNewCardChoice(): [NewCardChoice, (choice: NewCardChoice) => void] {
  const [choice, setChoice] = useState<NewCardChoice>(() => {
    try {
      const saved = localStorage.getItem(NEW_CARDS_KEY)
      const value = saved === "all" ? "all" : Number(saved)
      return (NEW_CARD_CHOICES as readonly unknown[]).includes(value) ? (value as NewCardChoice) : NEW_CARD_CHOICES[0]
    } catch {
      return NEW_CARD_CHOICES[0]
    }
  })
  const update = (next: NewCardChoice) => {
    setChoice(next)
    try {
      localStorage.setItem(NEW_CARDS_KEY, String(next))
    } catch {
      // Storage blocked: the choice lasts until reload.
    }
  }
  return [choice, update]
}
