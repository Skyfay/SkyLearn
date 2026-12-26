import { CheckIcon, XIcon } from "lucide-react"
import { cn } from "@/lib/utils"

// The filled square that marks an answer as right (check) or wrong (cross). The caller sizes it
// (`size-6 rounded-md` in an option). It is decoration: the feedback text says the same in words.
export function AnswerMark({ correct, className }: { correct: boolean; className?: string }) {
  const Icon = correct ? CheckIcon : XIcon
  return (
    <span
      aria-hidden="true"
      data-mark={correct ? "right" : "wrong"}
      className={cn("inline-flex flex-none items-center justify-center text-feedback-foreground", correct ? "bg-success" : "bg-destructive", className)}
    >
      <Icon className="size-[62%]" strokeWidth={3} />
    </span>
  )
}

/** The mark at the start of a feedback message. */
export function FeedbackMark({ correct }: { correct: boolean }) {
  return <AnswerMark correct={correct} className="size-8 rounded-[9px]" />
}
