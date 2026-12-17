import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// A picture from the content build: a flag (flag-icons, 4:3, under /flags/) or a coat of arms
// (a shield in its own shape, under /images/). The alt text never names the country, so the
// picture does not give the answer away; `label` names it where that is fine (after answering).
export function Flag({ src, label, className }: { src: string; label?: string; className?: string }) {
  const flag = isFlag(src)
  return (
    <img
      src={src}
      alt={label ?? (flag ? m.flag_alt() : m.arms_alt())}
      draggable={false}
      className={cn(
        "block aspect-[4/3] w-auto select-none",
        flag ? "rounded-[10px] border object-cover" : "border-0 object-contain",
        className,
        // A shield has its own outline: no frame, whatever the caller rounds.
        !flag && "rounded-none",
      )}
    />
  )
}

/** Whether a picture is a flag (else a coat of arms). */
export function isFlag(src: string): boolean {
  return src.startsWith("/flags/")
}
