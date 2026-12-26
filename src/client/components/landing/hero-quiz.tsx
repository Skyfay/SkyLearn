import { useState } from "react"
import { Link } from "@tanstack/react-router"
import { CheckIcon, Clock3Icon, FlameIcon } from "lucide-react"
import finlandFlag from "flag-icons/flags/4x3/fi.svg"
import { Button } from "@/components/ui/button"
import { AnswerMark, FeedbackMark } from "@/components/learn/answer-mark"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { split } from "./text"
import { brand, instance } from "@/lib/instance"

// The playable three-question quiz in the hero of the landing page (design board "Website
// Startseite"). It runs only in the browser and stores nothing.

type Question = {
  pack: () => string
  ask: () => string
  options: () => string
  right: number
  ok: () => string
  tip: () => string
  prompt: () => React.ReactNode
}

const QUESTIONS: Question[] = [
  {
    pack: m.landing_quiz_flag_pack,
    ask: m.landing_quiz_flag_ask,
    options: m.landing_quiz_flag_options,
    right: 1,
    ok: m.landing_quiz_flag_ok,
    tip: m.landing_quiz_flag_tip,
    prompt: () => <img src={finlandFlag} alt={m.flag_alt()} draggable={false} className="h-[120px] w-40 rounded-[10px] border object-cover" />,
  },
  {
    pack: m.landing_quiz_myth_pack,
    ask: m.landing_quiz_myth_ask,
    options: m.landing_quiz_myth_options,
    right: 2,
    ok: m.landing_quiz_myth_ok,
    tip: m.landing_quiz_myth_tip,
    prompt: () => (
      <div className="flex flex-col items-center gap-2.5 text-brand-text">
        <svg className="size-11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M3 21h18M4 10h16M12 3l9 5H3zM6 10v8M10 10v8M14 10v8M18 10v8" />
        </svg>
        <span className="text-[15px] text-muted-foreground">{m.landing_quiz_myth_symbols()}</span>
      </div>
    ),
  },
  {
    pack: m.landing_quiz_element_pack,
    ask: m.landing_quiz_element_ask,
    options: m.landing_quiz_element_options,
    right: 2,
    ok: m.landing_quiz_element_ok,
    tip: m.landing_quiz_element_tip,
    prompt: () => <span className="font-mono text-[64px] font-semibold tracking-[0.04em]">Au</span>,
  },
]

export function HeroQuiz() {
  const [index, setIndex] = useState(0)
  const [picked, setPicked] = useState<number | null>(null)
  const [score, setScore] = useState(0)

  const total = QUESTIONS.length
  const done = index >= total
  const question = QUESTIONS[Math.min(index, total - 1)]
  const options = split(question.options())
  const answered = picked !== null
  const right = picked === question.right
  const progress = ((done ? total : index + (answered ? 1 : 0)) / total) * 100

  const pick = (option: number) => {
    if (answered) return
    setPicked(option)
    if (option === question.right) setScore((value) => value + 1)
  }
  const next = () => {
    setIndex((value) => value + 1)
    setPicked(null)
  }
  const restart = () => {
    setIndex(0)
    setPicked(null)
    setScore(0)
  }

  return (
    <div>
      <section aria-label={m.landing_quiz_title()} className="overflow-hidden rounded-[20px] border bg-card shadow-card">
        <div className="flex items-center gap-3 border-b px-[18px] py-3.5">
          <span className="text-[13px] font-semibold">{m.landing_quiz_title()}</span>
          <span className="truncate text-[13px] text-muted-foreground">{question.pack()}</span>
          <span className="flex-1" />
          <span className="font-mono text-xs text-muted-foreground" aria-label={m.landing_quiz_progress({ current: Math.min(index + 1, total), total })}>
            {Math.min(index + 1, total)} / {total}
          </span>
        </div>
        <div className="h-[3px] bg-muted">
          <div className="h-full bg-primary transition-[width] duration-300" style={{ width: `${progress}%` }} />
        </div>

        {done ? (
          <div className="flex flex-col items-center gap-4 px-7 py-10 text-center">
            <span className="inline-flex size-14 items-center justify-center rounded-2xl border border-brand-line bg-brand-soft text-brand-text">
              <CheckIcon className="size-7" aria-hidden="true" />
            </span>
            <h3 className="text-[26px] font-semibold tracking-[-0.03em]">{m.landing_quiz_score({ score, total })}</h3>
            <p className="max-w-[340px] text-[15px] leading-normal text-muted-foreground">{m.landing_quiz_done_text(brand)}</p>
            <div className="flex flex-wrap justify-center gap-2.5">
              <Button nativeButton={false} render={<Link to="/login" search={{ tab: "register" }} />} className="h-[42px] rounded-[10px] px-[18px] font-semibold">
                {m.landing_quiz_create_account()}
              </Button>
              {instance.guestMode && (
                <Button nativeButton={false} render={<Link to="/dashboard" />} variant="outline" className="h-[42px] rounded-[10px] bg-card px-4">
                  {m.landing_quiz_guest()}
                </Button>
              )}
              <Button variant="ghost" className="h-[42px] rounded-[10px] px-4 text-muted-foreground" onClick={restart}>
                {m.landing_quiz_again()}
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-[18px] px-5 pt-6 pb-[22px] sm:px-6">
            <div className="flex h-[168px] items-center justify-center rounded-[14px] border bg-muted">{question.prompt()}</div>
            <h3 className="text-[22px] font-semibold tracking-[-0.02em]">{question.ask()}</h3>
            <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2">
              {options.map((label, option) => {
                const isRight = answered && option === question.right
                const isWrong = answered && option === picked && !right
                return (
                  <button
                    key={label}
                    type="button"
                    onClick={() => pick(option)}
                    disabled={answered}
                    aria-pressed={picked === option}
                    className={cn(
                      "flex h-[50px] items-center gap-2.5 rounded-[11px] border border-border-strong bg-background px-3.5 text-left text-[15px] font-medium transition-colors",
                      !answered && "cursor-pointer hover:border-brand-line hover:bg-brand-soft",
                      answered && !isRight && !isWrong && "text-muted-foreground",
                      isRight && "border-success-line bg-success-soft font-semibold text-foreground",
                      isWrong && "border-destructive-line bg-destructive-soft font-semibold text-foreground",
                    )}
                  >
                    {isRight || isWrong ? (
                      <AnswerMark correct={isRight} className="size-[22px] rounded-md" />
                    ) : (
                      <span className="inline-flex size-[22px] flex-none items-center justify-center rounded-md border border-border-strong font-mono text-xs text-muted-foreground">
                        {option + 1}
                      </span>
                    )}
                    {label}
                  </button>
                )
              })}
            </div>
            <div aria-live="polite">
              {answered ? (
                <div className="flex items-center gap-3 rounded-xl border bg-muted px-3.5 py-3">
                  <FeedbackMark correct={right} />
                  <div className="flex flex-1 flex-col gap-0.5">
                    <strong className={cn("text-sm", right ? "text-success" : "text-destructive")}>
                      {right ? m.landing_quiz_right() : m.landing_quiz_wrong({ answer: options[question.right] })}
                    </strong>
                    <span className="text-[13px] text-muted-foreground">{right ? question.ok() : question.tip()}</span>
                  </div>
                  <Button className="h-[38px] rounded-[9px] px-3.5 font-semibold" onClick={next} autoFocus>
                    {m.landing_quiz_next()}
                  </Button>
                </div>
              ) : (
                <span className="text-[13px] text-muted-foreground-2">{m.landing_quiz_hint()}</span>
              )}
            </div>
          </div>
        )}
      </section>

      <div aria-hidden="true" className="mt-4 flex flex-wrap gap-2.5">
        <div className="flex items-center gap-2.5 rounded-[14px] border bg-card py-2 pr-3.5 pl-2 shadow-card">
          <span className="inline-flex size-8 items-center justify-center rounded-[9px] border border-brand-line bg-brand-soft text-brand-text">
            <FlameIcon className="size-4" />
          </span>
          <span className="flex flex-col">
            <strong className="text-sm">{m.landing_float_streak()}</strong>
            <span className="text-xs text-muted-foreground">{m.landing_float_streak_sub()}</span>
          </span>
        </div>
        <div className="flex items-center gap-2.5 rounded-[14px] border bg-card py-2 pr-3.5 pl-2 shadow-card">
          <span className="inline-flex size-8 items-center justify-center rounded-[9px] border bg-muted text-muted-foreground">
            <Clock3Icon className="size-4" />
          </span>
          <span className="text-sm">
            {m.landing_float_next_prefix()} <strong>{m.landing_float_next_value()}</strong>
          </span>
        </div>
      </div>
    </div>
  )
}
