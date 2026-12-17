import { cn } from "@/lib/utils"

const R = 15
const C = 2 * Math.PI * R

/** A 38 px ring with the known share of a pack in the middle ("–" while nothing is known). */
export function ProgressRing({ percent, className }: { percent: number; className?: string }) {
  return (
    <span className={cn("relative inline-flex size-[38px] flex-none", className)}>
      <svg viewBox="0 0 38 38" className="size-full -rotate-90" aria-hidden="true">
        <circle cx="19" cy="19" r={R} fill="none" strokeWidth="4" className="stroke-secondary" />
        {percent > 0 && (
          <circle cx="19" cy="19" r={R} fill="none" strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(C * percent) / 100} ${C}`} className="stroke-level-mastered" />
        )}
      </svg>
      <span className="absolute inset-0 flex items-center justify-center font-mono text-[10px] font-semibold">{percent > 0 ? percent : "–"}</span>
    </span>
  )
}
