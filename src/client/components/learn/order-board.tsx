import { useEffect, useRef, useState } from "react"
import { RotateCcwIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { AnswerMark, FeedbackMark } from "@/components/learn/answer-mark"
import { Flag } from "@/components/learn/flag"
import { exerciseQuestion } from "@/components/learn/labels"
import { formatNumber, itemNumber, itemText, type ContentExercise, type LoadedPack } from "@/lib/content"
import type { OrderFeedback, Task } from "@/lib/learning/use-learning-session"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// "order": the items of a board in shuffled order below numbered places. Tapping an item puts it
// in the next free place, tapping a placed item takes it back. Once every place is filled the
// learner checks; each item is right if it sits where the sorted order puts it.

export function OrderBoard(props: {
  pack: LoadedPack
  exercise: ContentExercise
  task: Extract<Task, { kind: "order" }>
  feedback: OrderFeedback | null
  onArrange: (placed: string[]) => void
  onNext: () => void
}) {
  const { pack, exercise, task, feedback } = props
  const [placed, setPlaced] = useState<string[]>([])
  const shown = feedback ? feedback.placed : placed
  const pool = task.keys.filter((key) => !shown.includes(key))
  const imagePrompt = pack.dataset.properties[exercise.prompt]?.type === "image"
  const unit = pack.dataset.properties[exercise.answer]?.unit
  const value = (key: string) => formatNumber(itemNumber(pack.items.get(key), exercise.answer), unit)
  const label = (key: string, className: string) =>
    imagePrompt ? <Flag src={itemText(pack.items.get(key), exercise.prompt)} label={itemText(pack.items.get(key), "name")} className={className} /> : itemText(pack.items.get(key), exercise.prompt)
  const full = placed.length === task.keys.length

  return (
    <>
      <section className="flex w-full max-w-[620px] flex-col gap-[18px] md:gap-[22px] md:rounded-[20px] md:border md:bg-card md:p-7 md:shadow-card" data-testid="order-board">
        <div className="flex flex-col gap-1 text-center">
          <h1 className="text-2xl font-semibold tracking-[-0.02em] text-balance md:text-[22px]">{exerciseQuestion(exercise.id)}</h1>
          <p className="text-[13px] text-muted-foreground">{feedback ? m.order_result({ right: feedback.right.length, total: task.keys.length }) : m.order_hint()}</p>
        </div>
        <ol className="flex flex-col gap-2" aria-label={m.order_places()}>
          {task.keys.map((_, index) => {
            const key = shown[index]
            const state = !feedback || !key ? "open" : feedback.right.includes(key) ? "right" : "wrong"
            return (
              <li key={index} className="flex items-center gap-2.5">
                <span className="w-6 flex-none text-right font-mono text-sm text-muted-foreground">{index + 1}</span>
                {key ? (
                  <button
                    type="button"
                    data-key={key}
                    data-state={state}
                    disabled={!!feedback}
                    aria-label={feedback ? undefined : m.order_take_back({ name: itemText(pack.items.get(key), exercise.prompt) || itemText(pack.items.get(key), "name") })}
                    onClick={() => setPlaced((list) => list.filter((k) => k !== key))}
                    className={cn(
                      "flex min-h-12 flex-1 items-center justify-between gap-3 rounded-xl border px-4 py-2 text-left text-base font-medium transition-colors md:min-h-11 md:text-[15px]",
                      state === "open" && "cursor-pointer border-brand-line bg-brand-soft hover:bg-brand-soft/60",
                      state === "right" && "border-success-line bg-success-soft font-semibold",
                      state === "wrong" && "border-destructive-line bg-destructive-soft font-semibold",
                    )}
                  >
                    <span className="flex items-center">{label(key, "h-9")}</span>
                    {feedback && (
                      <span className="flex flex-none items-center gap-3 font-mono text-[13px] font-normal text-muted-foreground">
                        {value(key)}
                        <AnswerMark correct={state === "right"} className="size-6 rounded-md" />
                      </span>
                    )}
                  </button>
                ) : (
                  <span className="flex min-h-12 flex-1 items-center rounded-xl border border-dashed border-border-strong px-4 text-sm text-muted-foreground-2 md:min-h-11" aria-hidden="true">
                    {index === placed.length ? m.order_next_place() : ""}
                  </span>
                )}
              </li>
            )
          })}
        </ol>
        {!feedback && (
          <>
            <div role="group" aria-label={m.order_pool()} className="flex flex-wrap justify-center gap-2" data-testid="order-pool">
              {pool.map((key) => (
                <button
                  key={key}
                  type="button"
                  data-key={key}
                  onClick={() => setPlaced((list) => (list.includes(key) ? list : [...list, key]))}
                  className="inline-flex min-h-11 cursor-pointer items-center rounded-xl border border-border-strong bg-background px-4 py-2 text-base font-medium transition-colors hover:border-brand-line hover:bg-brand-soft/40 md:text-[15px]"
                >
                  {label(key, "h-8")}
                </button>
              ))}
            </div>
            <div className="flex gap-2.5">
              <Button className="h-12 flex-1 rounded-xl font-semibold" disabled={!full} onClick={() => props.onArrange(placed)} data-testid="order-check">
                {m.typein_check()}
              </Button>
              <Button variant="outline" className="h-12 gap-1.5 rounded-xl bg-card px-4" disabled={!placed.length} onClick={() => setPlaced([])}>
                <RotateCcwIcon aria-hidden="true" />
                {m.order_reset()}
              </Button>
            </div>
          </>
        )}
      </section>
      {feedback && <OrderResult pack={props.pack} exercise={exercise} feedback={feedback} value={value} onNext={props.onNext} />}
    </>
  )
}

function OrderResult(props: { pack: LoadedPack; exercise: ContentExercise; feedback: OrderFeedback; value: (key: string) => string; onNext: () => void }) {
  const { feedback } = props
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => button.current?.focus(), [])
  const perfect = feedback.right.length === feedback.placed.length
  const name = (key: string) => itemText(props.pack.items.get(key), props.exercise.prompt) || itemText(props.pack.items.get(key), "name")
  return (
    <div className="fixed inset-x-0 bottom-0 z-10 md:static md:w-full md:max-w-[620px]">
      <div
        role="status"
        data-testid="feedback"
        data-correct={perfect}
        className="flex flex-col gap-3.5 border-t bg-muted px-[18px] pt-[18px] pb-[30px] md:flex-row md:flex-wrap md:items-center md:rounded-2xl md:border md:px-[18px] md:py-4"
      >
        <div className="flex items-center gap-3 md:min-w-[260px] md:flex-1">
          <FeedbackMark correct={perfect} />
          <div className="flex min-w-0 flex-1 flex-col gap-1 md:gap-[3px]">
            <strong className={cn("text-[17px] md:text-[15px]", perfect ? "text-success" : "text-destructive")}>{perfect ? m.order_perfect() : m.order_wrong()}</strong>
            {!perfect && (
              <span className="text-sm leading-[1.45] text-muted-foreground md:text-[13px]" data-testid="order-expected">
                {feedback.expected.map((key, index) => `${index + 1}. ${name(key)}`).join(" · ")}
              </span>
            )}
          </div>
        </div>
        <Button ref={button} onClick={props.onNext} className="h-[54px] rounded-[14px] text-base font-semibold md:h-[42px] md:rounded-[10px] md:px-[18px] md:text-sm">
          {m.session_next()} <span className="hidden font-mono text-[11px] opacity-75 md:inline">↵</span>
        </Button>
      </div>
    </div>
  )
}
