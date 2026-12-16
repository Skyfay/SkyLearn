import { useEffect, useRef, useState } from "react"
import { Button } from "@/components/ui/button"
import { Flag } from "@/components/learn/flag"
import { itemText, type ContentExercise, type LoadedPack } from "@/lib/content"
import type { MatchFeedback, Task } from "@/lib/learning/use-learning-session"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// "match": up to six prompts (flags) and their answers (names), shuffled on both sides. Pick a
// prompt, then its answer; a wrong pair flashes red and counts the prompt's item as missed.

export function MatchBoard(props: {
  pack: LoadedPack
  exercise: ContentExercise
  task: Extract<Task, { kind: "match" }>
  matched: string[]
  missed: string[]
  feedback: MatchFeedback | null
  onPair: (promptKey: string, answerKey: string) => boolean
  onNext: () => void
}) {
  const { pack, exercise, task, matched } = props
  const [selected, setSelected] = useState<string | null>(null)
  const [wrong, setWrong] = useState<{ prompt: string; answer: string } | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const imagePrompt = pack.dataset.properties[exercise.prompt]?.type === "image"
  const show = (key: string, property: string, image: boolean, className: string) =>
    image ? <Flag src={itemText(pack.items.get(key), property)} className={className} /> : itemText(pack.items.get(key), property)

  const pickAnswer = (answerKey: string) => {
    if (!selected || matched.includes(answerKey)) return
    const fits = props.onPair(selected, answerKey)
    if (fits) setSelected(null)
    else {
      setWrong({ prompt: selected, answer: answerKey })
      clearTimeout(timer.current)
      timer.current = setTimeout(() => setWrong(null), 600)
    }
  }

  const tile = "rounded-xl border border-border-strong bg-background transition-colors disabled:cursor-default"
  const done = !!props.feedback
  return (
    <>
      <section className="flex w-full max-w-[620px] flex-col gap-[18px] md:gap-[22px] md:rounded-[20px] md:border md:bg-card md:p-7 md:shadow-card">
        <div className="flex flex-col gap-1 text-center">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] md:text-[22px]">{m.match_title()}</h1>
          <p className="text-[13px] text-muted-foreground">{m.match_hint()}</p>
        </div>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <div role="group" aria-label={m.match_prompts()} className="grid grid-cols-3 gap-2 md:grid-cols-2">
            {task.keys.map((key, index) => {
              const isMatched = matched.includes(key)
              const isSelected = selected === key
              const isWrong = wrong?.prompt === key
              return (
                <button
                  key={key}
                  type="button"
                  data-key={key}
                  data-state={isMatched ? "matched" : isSelected ? "selected" : "open"}
                  disabled={isMatched || done}
                  aria-pressed={isSelected}
                  aria-label={imagePrompt ? (isMatched ? m.flag_of({ name: itemText(pack.items.get(key), "name") }) : m.option_number({ number: index + 1 })) : undefined}
                  onClick={() => setSelected(isSelected ? null : key)}
                  className={cn(
                    tile,
                    "flex items-center justify-center p-2",
                    !isMatched && "cursor-pointer hover:border-brand-line",
                    isSelected && "border-brand-line bg-brand-soft",
                    isMatched && "border-success-line bg-success-soft opacity-70",
                    isWrong && "border-destructive-line bg-destructive-soft",
                  )}
                >
                  {show(key, exercise.prompt, imagePrompt, "h-[52px] md:h-[58px]")}
                </button>
              )
            })}
          </div>
          <div role="group" aria-label={m.match_answers()} className="grid grid-cols-2 gap-2 md:grid-cols-1">
            {task.names.map((key) => {
              const isMatched = matched.includes(key)
              const isWrong = wrong?.answer === key
              return (
                <button
                  key={key}
                  type="button"
                  data-key={key}
                  data-state={isMatched ? "matched" : "open"}
                  disabled={isMatched || done || !selected}
                  onClick={() => pickAnswer(key)}
                  className={cn(
                    tile,
                    "min-h-11 px-3 py-2 text-left text-sm font-medium",
                    !isMatched && selected && "cursor-pointer hover:border-brand-line hover:bg-brand-soft/40",
                    isMatched && "border-success-line bg-success-soft text-success",
                    isWrong && "border-destructive-line bg-destructive-soft text-destructive",
                  )}
                >
                  {itemText(pack.items.get(key), exercise.answer)}
                </button>
              )
            })}
          </div>
        </div>
      </section>
      {props.feedback && <MatchResult feedback={props.feedback} onNext={props.onNext} />}
    </>
  )
}

function MatchResult({ feedback, onNext }: { feedback: MatchFeedback; onNext: () => void }) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => button.current?.focus(), [])
  const perfect = feedback.firstTry === feedback.total
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 bg-background md:static md:w-full md:max-w-[620px] md:bg-transparent">
      <div
        role="status"
        data-testid="feedback"
        data-correct={perfect}
        className={cn(
          "flex flex-col gap-3.5 border-t px-[18px] pt-[18px] pb-[30px] md:flex-row md:flex-wrap md:items-center md:rounded-2xl md:border md:px-[18px] md:py-4",
          perfect ? "border-success-line bg-success-soft" : "border-border-strong bg-card",
        )}
      >
        <div className="flex flex-col gap-1 md:min-w-[260px] md:flex-1 md:gap-[3px]">
          <strong className={cn("text-[17px] md:text-[15px]", perfect && "text-success")}>{m.match_done({ first: feedback.firstTry, total: feedback.total })}</strong>
          {!perfect && <span className="text-sm leading-[1.45] text-muted-foreground md:text-[13px]">{m.match_done_text()}</span>}
        </div>
        <Button ref={button} onClick={onNext} className="h-[54px] rounded-[14px] text-base font-semibold md:h-[42px] md:rounded-[10px] md:px-[18px] md:text-sm">
          {m.session_next()} <span className="hidden font-mono text-[11px] opacity-75 md:inline">↵</span>
        </Button>
      </div>
    </div>
  )
}
