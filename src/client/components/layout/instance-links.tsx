import { SOURCE_CODE } from "@shared/open-source"
import { instance, instanceText } from "@/lib/instance"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

/** "Part of Sky Services · Made in Switzerland": the operator's line, or null without one. */
export function instanceNote(): string | null {
  const parts = [
    instance.servicesName ? m.instance_part_of({ services: instanceText(instance.servicesName) }) : null,
    instanceText(instance.footerNote),
  ].filter(Boolean)
  return parts.length ? parts.join(" · ") : null
}

/**
 * The small links every page frame carries (start page footer, sign-in, account menu): the source
 * code of SkyLearn. It stays whatever name and logo the instance has.
 */
export function InstanceLinks({ className }: { className?: string }) {
  if (!SOURCE_CODE.public) return null
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground", className)}>
      <SourceCodeLink />
    </div>
  )
}

export function SourceCodeLink() {
  return (
    <a href={SOURCE_CODE.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 hover:text-foreground">
      <GitHubMark className="size-4" />
      {m.source_code()}
    </a>
  )
}

/** The GitHub mark (lucide-react has no brand icons). */
function GitHubMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  )
}
