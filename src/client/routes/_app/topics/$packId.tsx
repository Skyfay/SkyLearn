import { useState } from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { DumbbellIcon, GlobeIcon, GraduationCapIcon, TimerIcon } from "lucide-react"
import { DIFFICULTIES, isExerciseModuleType, MODULES_WITH_DIFFICULTY, type Difficulty } from "@shared/exercises/registry"
import { isDue, progressLevel, retrievability, type CardState, type ProgressLevel } from "@shared/learning/fsrs"
import { NEW_CARD_CHOICES, newCardLimit, type AnswerPreference, type NewCardChoice } from "@shared/learning/plan"
import { gemTier } from "@shared/awards"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import { Gem, gemName } from "@/components/awards/gem"
import { Flag } from "@/components/learn/flag"
import { answerText, answerTitle, clock, collectionTitle, difficultyTitle, exerciseText, exerciseTitle, levelTitle, relativeTime } from "@/components/learn/labels"
import { useBests } from "@/lib/learning/bests"
import { itemText, localized, usePack } from "@/lib/content"
import { useCardStates, useScheduler } from "@/lib/learning/progress"
import { useLearnToday } from "@/lib/learning/selection"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// A topic (pack): what it holds, how well it is known, and where a session starts. Layout from the
// design canvas ("Thema / Paket"): title and actions, level tiles, exercise choice, card table.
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
  const bests = useBests(packId, states.userId)
  const learnToday = useLearnToday()
  const inToday = learnToday.has(packId)

  if (pack.notFound) return <p className="text-sm text-muted-foreground">{m.session_not_found()}</p>
  if (!pack.data) return <p className="text-sm text-muted-foreground" role="status">{m.session_loading()}</p>

  const { pack: info, keys, items } = pack.data
  const exercise = info.exercises.find((e) => e.id === exerciseId) ?? info.exercises[0]
  const modules = exercise.modules.map((module) => module.type)
  const preference = answer === "auto" || modules.includes(answer) ? answer : "auto"
  const cards = states.cards.get(exercise.id) ?? new Map<string, CardState>()
  const now = Date.now()
  const rows = keys.map((key) => {
    const card = cards.get(key)
    return {
      key,
      name: itemText(items.get(key), "name"),
      flag: itemText(items.get(key), "flag"),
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
  const sessionSearch = { exercise: exercise.id, answer: preference, ...(leveled ? { difficulty } : {}) }
  const bestOf = (level: string) => bests.data?.find((b) => b.exerciseId === exercise.id && b.format === "time-trial" && b.difficulty === level)
  const best = bestOf(leveled ? difficulty : "")
  const learnNew = Math.min(newCount, newCardLimit(newCards))

  return (
    <div className="flex flex-col gap-[22px]">
      <div className="flex flex-wrap items-end justify-between gap-[18px]">
        <div className="flex items-center gap-4">
          <span className="inline-flex size-14 flex-none items-center justify-center rounded-[14px] border border-brand-line bg-brand-soft text-brand-text">
            <GlobeIcon aria-hidden="true" className="size-[26px]" />
          </span>
          <div className="flex flex-col gap-1">
            <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{localized(info.title)}</h1>
            <span className="text-sm text-muted-foreground">
              {m.pack_items({ count: info.itemCount })} · {collectionTitle(info.collection)}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <label
            className="inline-flex h-10 cursor-pointer items-center gap-2.5 rounded-[10px] border border-border-strong px-3.5 text-sm font-medium"
            title={inToday ? (learnToday.byStart(packId) ? m.pack_learn_today_started() : m.pack_learn_today_on()) : m.pack_learn_today_off()}
          >
            <Switch checked={inToday} disabled={!learnToday.ready} onCheckedChange={(checked) => learnToday.setIncluded(packId, checked)} data-testid="pack-learn-today" />
            {m.pack_learn_today()}
          </label>
        </div>
      </div>

      {!states.userId && <p className="text-[13px] text-muted-foreground">{m.guest_note()}</p>}
      {states.error && <p className="text-[13px] text-warning">{m.progress_error()}</p>}

      <div className="grid grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-3">
        {(["mastered", "consolidated", "learning", "new"] as const).map((level) => (
          <div key={level} className="flex flex-col gap-1 rounded-[14px] border bg-card px-4 py-3.5 shadow-card">
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <span aria-hidden="true" className={cn("size-2 rounded-full", levelDot[level])} />
              {levelTitle(level)}
            </span>
            <strong className="text-2xl font-semibold tracking-[-0.03em]" data-testid={`level-${level}`}>
              {states.ready ? count(level) : "–"}
            </strong>
          </div>
        ))}
        {states.userId && (
          <div className="flex flex-col gap-1 rounded-[14px] border bg-card px-4 py-3.5 shadow-card">
            <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>
                {m.pack_best()}
                {leveled && ` · ${difficultyTitle(difficulty)}`}
              </span>
              {leveled ? (
                <span className="flex items-center gap-1" data-testid="pack-gems">
                  {DIFFICULTIES.map((level) => {
                    const tier = gemTier(bestOf(level)?.scorePercent ?? 0)
                    return <Gem key={level} tier={tier} size={level === difficulty ? 24 : 18} label={`${difficultyTitle(level)}: ${gemName(tier)}`} />
                  })}
                </span>
              ) : (
                <Gem tier={gemTier(best?.scorePercent ?? 0)} size={24} />
              )}
            </span>
            <strong className={cn("font-mono font-semibold tracking-[-0.03em]", best ? "text-2xl" : "text-[15px] leading-8 text-muted-foreground")} data-testid="pack-best">
              {best ? `${new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(best.scorePercent)} % · ${clock(best.timeMs)}` : m.pack_best_none()}
            </strong>
          </div>
        )}
      </div>

      <Choice
        heading={m.exercise_heading()}
        name="exercise"
        value={exercise.id}
        options={info.exercises.map((e) => ({ id: e.id, title: exerciseTitle(e.id), text: exerciseText(e.id) }))}
        onChange={setExerciseId}
      />
      {leveled && (
        <Choice
          heading={m.difficulty_heading()}
          name="difficulty"
          value={difficulty}
          options={DIFFICULTIES.map((id) => ({ id, title: difficultyTitle(id), text: { easy: m.difficulty_easy_text, normal: m.difficulty_normal_text, hard: m.difficulty_hard_text }[id]() }))}
          onChange={(id) => setDifficulty(id as Difficulty)}
        />
      )}
      {modules.length > 1 && (
        <Choice
          heading={m.answer_heading()}
          name="answer"
          value={preference}
          options={(["auto", ...modules.filter((module) => module !== "flashcard" && module !== "map-tap")] as AnswerPreference[]).map((id) => ({ id, title: answerTitle(id), text: answerText(id) }))}
          onChange={(id) => setAnswer(id as AnswerPreference)}
        />
      )}

      <section className="flex flex-col gap-2.5" aria-labelledby="modes-heading">
        <h2 id="modes-heading" className="text-[15px] font-semibold">
          {m.mode_heading()}
        </h2>
        <div className="grid gap-3 md:grid-cols-3">
          <ModeCard icon={GraduationCapIcon} title={m.mode_learn_title()} text={m.mode_learn_text()}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[13px] text-muted-foreground" id="new-cards-label">
                {m.mode_new_cards()}
              </span>
              <div role="radiogroup" aria-labelledby="new-cards-label" className="flex gap-0.5 rounded-[10px] bg-secondary p-[3px] text-[13px]">
                {NEW_CARD_CHOICES.map((choice) => (
                  <button
                    key={choice}
                    type="button"
                    role="radio"
                    aria-checked={newCards === choice}
                    data-testid={`new-cards-${choice}`}
                    onClick={() => setNewCards(choice)}
                    className={cn("h-8 min-w-11 cursor-pointer rounded-lg px-2.5", newCards === choice ? "bg-card text-foreground shadow-card" : "text-muted-foreground")}
                  >
                    {choice === "all" ? m.mode_new_all() : choice}
                  </button>
                ))}
              </div>
            </div>
            <Button
              nativeButton={false}
              render={<Link to="/learn/$packId" params={{ packId }} search={{ ...sessionSearch, newCards }} />}
              className="h-10 w-full rounded-[10px] px-4 font-semibold"
              data-testid="start-learn"
            >
              {dueCount > 0 ? m.pack_learn_due({ count: dueCount }) : learnNew > 0 ? m.pack_learn_new({ count: learnNew }) : m.learn_start()}
            </Button>
          </ModeCard>
          <ModeCard icon={DumbbellIcon} title={m.pack_practice_all()} text={m.mode_practice_text()}>
            <Button
              nativeButton={false}
              variant="outline"
              render={<Link to="/learn/$packId" params={{ packId }} search={{ ...sessionSearch, mode: "practice" }} />}
              className="h-10 w-full rounded-[10px] border-border-strong bg-transparent px-4 font-medium"
              data-testid="start-practice"
            >
              {m.pack_practice_all()}
            </Button>
          </ModeCard>
          <ModeCard icon={TimerIcon} title={m.pack_time_trial()} text={m.mode_trial_text()}>
            <Button
              nativeButton={false}
              variant="outline"
              render={<Link to="/learn/$packId" params={{ packId }} search={{ ...sessionSearch, format: "time-trial" }} />}
              className="h-10 w-full rounded-[10px] border-border-strong bg-transparent px-4 font-medium"
              data-testid="start-time-trial"
            >
              {m.mode_trial_start()}
            </Button>
          </ModeCard>
        </div>
      </section>

      <section className="flex flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <h2 className="text-[15px] font-semibold">{m.pack_cards()}</h2>
          <div role="tablist" aria-label={m.pack_filter()} className="flex gap-0.5 rounded-[10px] bg-secondary p-[3px] text-[13px]">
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
                className={cn("h-[30px] cursor-pointer rounded-lg px-3", filter === id ? "bg-card text-foreground shadow-card" : "text-muted-foreground")}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <div className="overflow-x-auto rounded-[14px] border bg-card shadow-card">
          <table className="w-full min-w-[560px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="border-b px-4 py-3 font-medium">{m.col_item()}</th>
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
                  <td colSpan={4} className="px-4 py-6 text-center text-[13px] text-muted-foreground">
                    {m.no_cards_match()}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}

function ModeCard(props: { icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean | "true" }>; title: string; text: string; children: React.ReactNode }) {
  const Icon = props.icon
  return (
    <div className="flex flex-col gap-3 rounded-[14px] border bg-card px-4 py-3.5 shadow-card">
      <div className="flex items-start gap-3">
        <span className="inline-flex size-9 flex-none items-center justify-center rounded-[10px] border border-brand-line bg-brand-soft text-brand-text">
          <Icon aria-hidden="true" className="size-[18px]" />
        </span>
        <span className="flex flex-col gap-[3px]">
          <strong className="text-sm font-semibold">{props.title}</strong>
          <span className="text-[13px] leading-[1.45] text-muted-foreground">{props.text}</span>
        </span>
      </div>
      <div className="mt-auto flex flex-col gap-3">{props.children}</div>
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

function Choice(props: { heading: string; name: string; value: string; options: { id: string; title: string; text: string }[]; onChange: (id: string) => void }) {
  return (
    <fieldset className="flex flex-col gap-2.5">
      <legend className="mb-2.5 text-[15px] font-semibold">{props.heading}</legend>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
        {props.options.map((option) => {
          const selected = option.id === props.value
          return (
            <label
              key={option.id}
              className={cn(
                "flex cursor-pointer items-start gap-3 rounded-[14px] border px-4 py-3.5 has-focus-visible:ring-3 has-focus-visible:ring-ring/40",
                selected ? "border-brand-line bg-brand-soft" : "bg-card",
              )}
            >
              <input type="radio" name={props.name} value={option.id} checked={selected} onChange={() => props.onChange(option.id)} className="sr-only" />
              <span aria-hidden="true" className={cn("mt-0.5 size-[18px] flex-none rounded-full", selected ? "border-[5px] border-primary" : "border-[1.5px] border-border-strong")} />
              <span className="flex flex-col gap-[3px]">
                <strong className="text-sm font-semibold">{option.title}</strong>
                {option.text && <span className="text-[13px] leading-[1.45] text-muted-foreground">{option.text}</span>}
              </span>
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
