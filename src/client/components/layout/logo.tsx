import { cn } from "@/lib/utils"

/** The SkyLearn mark: a card stack with a check, on the accent tile. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-[30px] flex-none items-center justify-center rounded-[9px] border border-brand-line bg-brand-soft text-brand-text",
        className,
      )}
    >
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <rect x="3" y="7" width="14" height="13" rx="2.5" />
        <path d="M7 4h11a3 3 0 0 1 3 3v10" />
        <path d="M7 13.5l2.5 2.5L13 11" />
      </svg>
    </span>
  )
}
