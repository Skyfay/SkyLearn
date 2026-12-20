import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// A picture from the content build: a flag (flag-icons, 4:3, under /flags/; or in its own
// proportions, under /flags/<dataset>/) or a coat of arms (a shield in its own shape, under
// /images/). The alt text never names the country, so the picture does not give the answer away;
// `label` names it where that is fine (after answering).
export function Flag({ src, label, className }: { src: string; label?: string; className?: string }) {
  const flag = isFlag(src)
  const alt = label ?? (flag ? m.flag_alt() : m.arms_alt())
  if (ownProportions(src)) {
    // The 4:3 box the caller sizes, with the flag centred in it: the frame follows the flag.
    return (
      <span className={cn("flex aspect-[4/3] w-auto items-center justify-center rounded-[10px] select-none", className)}>
        <img src={src} alt={alt} draggable={false} className="block max-h-full max-w-full rounded-[inherit] border" />
      </span>
    )
  }
  return (
    <img
      src={src}
      alt={alt}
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

/** Flags of a dataset's own (US states) keep their proportions; flag-icons are all 4:3. */
function ownProportions(src: string): boolean {
  return /^\/flags\/[^/]+\//.test(src)
}
