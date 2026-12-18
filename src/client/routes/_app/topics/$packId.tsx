import { useId, useState } from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import {
  ArrowRightIcon,
  ChevronDownIcon,
  DumbbellIcon,
  GraduationCapIcon,
  HeartIcon,
  PinIcon,
  SlidersHorizontalIcon,
  TimerIcon,
  ZapIcon,
  type LucideIcon,
} from "lucide-react"
import { DIFFICULTIES, isExerciseModuleType, MODULES_WITH_DIFFICULTY, QUESTION_TIME_LIMIT_MS, SURVIVAL_MODULES, type Difficulty } from "@shared/exercises/registry"
import { isDue, progressLevel, retrievability, type CardState, type ProgressLevel } from "@shared/learning/fsrs"
import { NEW_CARD_CHOICES, newCardLimit, type AnswerPreference, type NewCardChoice } from "@shared/learning/plan"
import { gemTier } from "@shared/awards"
import { NotFoundContent } from "@/components/layout/not-found"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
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
import { usePins } from "@/lib/learning/pins"
import { useLearnToday } from "@/lib/learning/selection"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { ScrollArea } from "@/components/ui/scroll-area"

// A topic (pack): what it holds, how well it is known, and where a session starts. Layout from the
// design canvas ("Themenseite neu", variant D): a calm page with the progress, what comes next and
// one start button; the choices (mode, exercise, answer or difficulty, new cards) sit in the start
// dialog, a bottom sheet on phones. The card table stays below.
// /topics/<pack>?exercise=flag-to-name&answer=type-in preselects the exercise and the answer.
export const Route = createFileRoute("/_app/topics/$packId")({
  staticData: { title: m.nav_topics },
  validateSearch: (search: Record<string, unknown>): { exercise?: string; answer?: AnswerPreference } => ({
    exercise: typeof search.exercise === "string" ? search.exercise : undefined,
    answer: search.answer === "auto" || (typeof search.answer === "string" && isExerciseModuleType(search.answer)) ? (search.answer as AnswerPreference) : undefined,
  }),
  component: TopicPage,
})

type Filter = "all" | "due" | "learning" | "new"

const levelDot: Record<ProgressLevel, string> = {
  new: "bg-level-new",
  learning: "bg-level-learning",
  consolidated: "bg-level-consolidated",
  mastered: "bg-level-mastered",
}

function TopicPage() {
  const { packId } = Route.useParams()
  const pack = usePack(packId)
  const states = useCardStates(pack.data?.pack.dataset, (id) => pack.data?.index.packs.find((p) => p.id === id)?.dataset)
  const sched = useScheduler()
  const search = Route.useSearch()
  const [exerciseId, setExerciseId] = useState<string | null>(search.exercise ?? null)
  const [answer, setAnswer] = useState<AnswerPreference>(search.answer ?? "auto")
  const [filter, setFilter] = useState<Filter>("all")
  const [difficulty, setDifficulty] = useState<Difficulty>("normal")
  const [newCards, setNewCards] = useNewCardChoice()
  const [startOpen, setStartOpen] = useState(false)
  const bests = useBests(packId, states.userId)

  if (pack.notFound) return <NotFoundContent className="mx-auto py-12 md:py-20" />
  if (!pack.data) return <p className="text-sm text-muted-foreground" role="status">{m.session_loading()}</p>

  const { pack: info, keys, items } = pack.data
  const exercise = info.exercises.find((e) => e.id === exerciseId) ?? info.exercises[0]
  const modules = exercise.modules.map((module) => module.type)
  const preference = answer === "auto" || modules.includes(answer) ? answer : "auto"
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
  const learnNew = Math.min(newCount, newCardLimit(newCards))
  // A rough guess: half a minute for a new card, twenty seconds for a review.
  const minutes = Math.max(1, Math.round((learnNew * 30 + dueCount * 20) / 60))
  const plan =
    dueCount > 0 ? m.pack_next_sub_due({ due: dueCount, fresh: learnNew, minutes }) : learnNew > 0 ? m.pack_next_sub_new({ minutes }) : m.pack_next_done_sub()
  const Icon = collectionIcon(info.collection)
  const masteredPercent = rows.length ? Math.round((count("mastered") / rows.length) * 100) : 0

  return (
    <div className="flex flex-col gap-[22px] max-md:pb-[90px]">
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
      {states.error && <p className="text-[13px] text-warning">{m.progress_error()}</p>}

      <ProgressBar
        counts={{ mastered: count("mastered"), consolidated: count("consolidated"), learning: count("learning"), new: newCount }}
        total={rows.length}
        ready={states.ready}
      />

      <div className="flex flex-wrap items-center gap-x-7 gap-y-5 rounded-2xl border bg-card px-7 py-6 shadow-card max-md:flex-nowrap max-md:gap-4 max-md:border-0 max-md:bg-transparent max-md:p-0 max-md:shadow-none">
        <ProgressRing percent={masteredPercent} />
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 max-md:gap-1">
          <span className="text-xs font-semibold tracking-[0.06em] text-brand-text uppercase">{m.pack_next()}</span>
          <strong className="text-[22px] font-semibold tracking-[-0.02em] max-md:text-[17px] max-md:leading-snug" data-testid="pack-next">
            {dueCount > 0 ? m.pack_next_due({ count: dueCount }) : learnNew > 0 ? m.pack_next_new({ count: learnNew }) : m.pack_next_done()}
          </strong>
          <span className="text-sm text-muted-foreground max-md:text-[13px]">{plan}</span>
        </div>
        <Button className="h-14 gap-2.5 rounded-xl px-8 text-[17px] font-semibold max-md:hidden" onClick={() => setStartOpen(true)} data-testid="pack-start">
          {m.pack_start()}
          <ArrowRightIcon aria-hidden="true" className="size-5" />
        </Button>
      </div>

      {states.userId && <BestCard leveled={leveled} bestOf={bestOf} />}

      <section className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="text-[15px] font-semibold">{m.pack_cards()}</h2>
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

      {/* Phones: the start button stays above the tab bar. */}
      <div className="fixed inset-x-0 bottom-[84px] z-10 border-t bg-background/95 px-[18px] pt-3 pb-[26px] backdrop-blur md:hidden">
        <Button className="h-[54px] w-full gap-2.5 rounded-xl text-[17px] font-semibold" onClick={() => setStartOpen(true)} data-testid="pack-start-mobile">
          {m.pack_start()}
          <ArrowRightIcon aria-hidden="true" className="size-5" />
        </Button>
      </div>

      <StartDialog
        open={startOpen}
        onOpenChange={setStartOpen}
        packId={packId}
        itemCount={rows.length}
        trialSize={info.timeTrialSize && info.timeTrialSize < rows.length ? info.timeTrialSize : undefined}
        learnLabel={dueCount > 0 ? m.pack_learn_due({ count: dueCount }) : learnNew > 0 ? m.pack_learn_new({ count: learnNew }) : m.learn_start()}
        learnPlan={plan}
        somethingToLearn={dueCount + learnNew > 0}
        best={bestOf(leveled ? difficulty : "")}
        survival={modules.some((module) => SURVIVAL_MODULES.includes(module))}
        survivalBest={(lives) => bests.data?.find((b) => b.exerciseId === exercise.id && b.format === `survival-${lives}` && b.difficulty === (leveled ? difficulty : ""))}
        exercises={info.exercises.map((e) => e.id)}
        exercise={exercise.id}
        onExercise={setExerciseId}
        answers={modules.length > 1 ? (["auto", ...modules.filter((module) => module !== "flashcard" && module !== "map-tap" && module !== "table-tap" && module !== "order")] as AnswerPreference[]) : []}
        answer={preference}
        onAnswer={setAnswer}
        difficulty={leveled ? difficulty : null}
        onDifficulty={setDifficulty}
        newCards={newCards}
        onNewCards={setNewCards}
      />
    </div>
  )
}

/**
 * The two switches of a topic, next to its title: pinned to the sidebar (the same pins as the
 * topics search) and part of "Learn today". Each shows its state by a filled icon on the accent
 * surface; the tooltip says what a press does and, for Learn today, why it is on.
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

function ProgressRing({ percent }: { percent: number }) {
  const radius = 52
  const length = 2 * Math.PI * radius
  return (
    <div className="relative size-[120px] flex-none max-md:size-24">
      <svg viewBox="0 0 120 120" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="10" className="stroke-secondary" />
        {percent > 0 && (
          <circle
            cx="60"
            cy="60"
            r={radius}
            fill="none"
            strokeWidth="10"
            strokeLinecap="round"
            className="stroke-primary"
            strokeDasharray={`${(length * percent) / 100} ${length}`}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="font-mono text-2xl font-medium max-md:text-xl" data-testid="pack-mastered">
          {percent} %
        </span>
        <span className="text-[11px] text-muted-foreground">{m.pack_mastered()}</span>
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

type Mode = "learn" | "practice" | "time-trial" | "survival"

/** Lives a survival run can start with. */
const SURVIVAL_LIVES = [3, 5] as const
type Lives = (typeof SURVIVAL_LIVES)[number]

/** "How do you want to start?": the mode, and behind "Options" the exercise, answer or difficulty and new cards. */
function StartDialog(props: {
  open: boolean
  onOpenChange: (open: boolean) => void
  packId: string
  itemCount: number
  learnLabel: string
  learnPlan: string
  somethingToLearn: boolean
  best: Best | undefined
  /** Whether the exercise can be played as survival (one question at a time). */
  survival: boolean
  survivalBest: (lives: Lives) => Best | undefined
  /** A time trial asks this many random items instead of all. */
  trialSize: number | undefined
  exercises: string[]
  exercise: string
  onExercise: (id: string) => void
  answers: AnswerPreference[]
  answer: AnswerPreference
  onAnswer: (id: AnswerPreference) => void
  difficulty: Difficulty | null
  onDifficulty: (id: Difficulty) => void
  newCards: NewCardChoice
  onNewCards: (choice: NewCardChoice) => void
}) {
  const recommended: Mode = props.somethingToLearn ? "learn" : "practice"
  const [mode, setMode] = useState<Mode | null>(null)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [lives, setLives] = useState<Lives>(3)
  const current = mode ?? recommended
  const base = { exercise: props.exercise, answer: props.answer, ...(props.difficulty ? { difficulty: props.difficulty } : {}) }
  const search =
    current === "learn"
      ? { ...base, newCards: props.newCards }
      : current === "practice"
        ? { ...base, mode: "practice" as const }
        : current === "survival"
          ? { ...base, format: `survival-${lives}` as const }
          : { ...base, format: "time-trial" as const }
  const modes: { id: Mode; icon: LucideIcon; title: string; text: string; go: string; testId: string }[] = [
    { id: "learn", icon: GraduationCapIcon, title: m.mode_learn_title(), text: `${props.learnPlan.replace(/\.?$/, ".")} ${m.start_learn_text()}`, go: props.learnLabel, testId: "start-learn" },
    {
      id: "practice",
      icon: DumbbellIcon,
      title: m.pack_practice_all(),
      text: m.start_practice_text(),
      go: m.pack_practice_count({ count: props.itemCount }),
      testId: "start-practice",
    },
    {
      id: "time-trial",
      icon: TimerIcon,
      title: m.pack_time_trial(),
      text: `${props.trialSize ? `${m.start_trial_sample({ count: props.trialSize })} ` : ""}${props.best ? m.start_trial_best({ best: formatBest(props.best) }) : m.start_trial_text()}`,
      go: m.mode_trial_start(),
      testId: "start-time-trial",
    },
  ]
  if (props.survival) {
    const best = props.survivalBest(lives)
    modes.push({
      id: "survival",
      icon: HeartIcon,
      title: m.mode_survival_title(),
      text: `${m.start_survival_text({ seconds: String(QUESTION_TIME_LIMIT_MS["multiple-choice"]! / 1000) })}${best ? ` ${m.start_survival_best({ lives, points: new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(best.scorePercent) })}` : ""}`,
      go: m.mode_survival_start(),
      testId: "start-survival",
    })
  }
  const chosen = modes.find((item) => item.id === current)!
  const summary = [
    props.exercises.length > 1 && exerciseTitle(props.exercise),
    props.difficulty ? difficultyTitle(props.difficulty) : props.answers.length > 0 && answerTitle(props.answer),
    current === "learn" && `${m.mode_new_cards()} ${props.newCards === "all" ? m.mode_new_all() : props.newCards}`,
  ]
    .filter(Boolean)
    .join(" · ")

  return (
    <Dialog
      open={props.open}
      onOpenChange={(open) => {
        props.onOpenChange(open)
        if (!open) setMode(null)
      }}
    >
      <DialogContent className="max-h-[92dvh] max-w-none grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto rounded-[18px] p-6 sm:max-w-none md:max-w-[520px] max-md:top-auto max-md:bottom-0 max-md:left-0 max-md:translate-x-0 max-md:translate-y-0 max-md:rounded-t-3xl max-md:rounded-b-none max-md:px-[18px] max-md:pt-3 max-md:pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <span aria-hidden="true" className="mx-auto h-1 w-10 rounded-full bg-border-strong md:hidden" />
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold tracking-[-0.02em]">{m.start_title()}</DialogTitle>
        </DialogHeader>
        <div role="radiogroup" aria-label={m.start_mode()} className="flex flex-col gap-2">
          {modes.map((item) => {
            const selected = item.id === current
            const ModeIcon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => setMode(item.id)}
                className={cn(
                  "flex cursor-pointer items-center gap-3.5 rounded-[13px] border px-4 py-3.5 text-left",
                  selected ? "border-brand-line bg-brand-soft" : "hover:bg-secondary/50",
                )}
              >
                <span
                  className={cn(
                    "inline-flex size-9 flex-none items-center justify-center rounded-[10px]",
                    selected ? "bg-primary text-primary-foreground" : "bg-secondary text-muted-foreground",
                  )}
                >
                  <ModeIcon aria-hidden="true" className="size-[18px]" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex items-center gap-2 text-[15px] font-semibold">
                    {item.title}
                    {item.id === recommended && (
                      <span className="rounded-full bg-brand-soft px-[7px] py-0.5 text-[11px] font-semibold text-brand-text">{m.start_recommended()}</span>
                    )}
                  </span>
                  <span className="text-[13px] leading-[1.4] text-muted-foreground">{item.text}</span>
                </span>
                <span
                  aria-hidden="true"
                  className={cn("size-[18px] flex-none rounded-full", selected ? "border-[5px] border-primary" : "border-[1.5px] border-border-strong")}
                />
              </button>
            )
          })}
        </div>

        {current === "survival" && (
          <Chips
            label={m.survival_lives_heading()}
            value={String(lives)}
            options={SURVIVAL_LIVES.map((count) => ({ id: String(count), title: String(count), testId: `lives-${count}` }))}
            onChange={(id) => setLives(Number(id) as Lives)}
          />
        )}

        {summary && (
          <div className="rounded-xl border">
            <button
              type="button"
              aria-expanded={optionsOpen}
              onClick={() => setOptionsOpen(!optionsOpen)}
              className="flex h-[50px] w-full cursor-pointer items-center gap-2.5 px-4 text-sm"
            >
              <SlidersHorizontalIcon aria-hidden="true" className="size-4 text-muted-foreground" />
              <span className="font-medium">{m.start_options()}</span>
              <span className="min-w-0 flex-1 truncate text-right text-[13px] text-muted-foreground">{summary}</span>
              <ChevronDownIcon aria-hidden="true" className={cn("size-4 text-muted-foreground transition-transform", optionsOpen && "rotate-180")} />
            </button>
            {optionsOpen && (
              <div className="flex flex-col gap-3.5 px-4 pt-1 pb-4">
                {props.exercises.length > 1 && (
                  <Chips
                    label={m.exercise_heading()}
                    value={props.exercise}
                    options={props.exercises.map((id) => ({ id, title: exerciseTitle(id) }))}
                    onChange={props.onExercise}
                    hint={exerciseText(props.exercise)}
                  />
                )}
                {props.difficulty ? (
                  <Chips
                    label={m.difficulty_heading()}
                    value={props.difficulty}
                    options={DIFFICULTIES.map((id) => ({ id, title: difficultyTitle(id) }))}
                    onChange={(id) => props.onDifficulty(id as Difficulty)}
                    hint={{ easy: m.difficulty_easy_text, normal: m.difficulty_normal_text, hard: m.difficulty_hard_text }[props.difficulty]()}
                  />
                ) : (
                  props.answers.length > 0 && (
                    <Chips
                      label={m.answer_heading()}
                      value={props.answer}
                      options={props.answers.map((id) => ({ id, title: answerTitle(id) }))}
                      onChange={(id) => props.onAnswer(id as AnswerPreference)}
                      hint={answerText(props.answer)}
                    />
                  )
                )}
                {current === "learn" && (
                  <Chips
                    label={m.mode_new_cards()}
                    value={String(props.newCards)}
                    options={NEW_CARD_CHOICES.map((choice) => ({
                      id: String(choice),
                      title: choice === "all" ? m.mode_new_all() : String(choice),
                      testId: `new-cards-${choice}`,
                    }))}
                    onChange={(id) => props.onNewCards(id === "all" ? "all" : (Number(id) as NewCardChoice))}
                  />
                )}
              </div>
            )}
          </div>
        )}

        <Button
          nativeButton={false}
          render={<Link to="/learn/$packId" params={{ packId: props.packId }} search={search} />}
          className="h-[52px] gap-2.5 rounded-xl text-base font-semibold"
          data-testid={chosen.testId}
        >
          {chosen.go}
          <ArrowRightIcon aria-hidden="true" className="size-5" />
        </Button>
      </DialogContent>
    </Dialog>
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
                "h-9 cursor-pointer rounded-full border px-3.5 text-[13px] max-md:h-10",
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
