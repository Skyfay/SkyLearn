import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// A flag from the content build (flag-icons, 4:3). The alt text never names the country, so the
// picture does not give the answer away; `label` names it where that is fine (after answering).
export function Flag({ src, label, className }: { src: string; label?: string; className?: string }) {
  return (
    <img
      src={src}
      alt={label ?? m.flag_alt()}
      draggable={false}
      className={cn("block aspect-[4/3] w-auto rounded-[10px] border object-cover select-none", className)}
    />
  )
}
