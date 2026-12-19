import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { LEGAL_KINDS, type LegalKind } from "@shared/legal"
import { SOURCE_CODE } from "@shared/open-source"
import { instance, instanceText } from "@/lib/instance"
import { legalHref, legalLinksQuery } from "@/lib/legal"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

const legalTitle: Record<LegalKind, () => string> = {
  privacy: m.legal_privacy,
  imprint: m.legal_imprint,
}

/** The operator's line (FOOTER_NOTE), such as "Made in Switzerland", or null without one. */
export function instanceNote(): string | null {
  return instanceText(instance.footerNote) ?? null
}

/** The instance's privacy policy and imprint, in that order, as far as it has them. */
export function useLegalLinks() {
  const { data: links } = useQuery(legalLinksQuery)
  return LEGAL_KINDS.flatMap((kind) => {
    const href = legalHref(links, kind)
    return href ? [{ kind, href, title: legalTitle[kind]() }] : []
  })
}

/**
 * The small links every page frame carries (start page footer, sign-in, account menu, legal pages):
 * the instance's privacy policy and imprint, where it has them, and the source code of SkyLearn,
 * which stays whatever name and logo the instance has.
 */
export function InstanceLinks({ className }: { className?: string }) {
  const legal = useLegalLinks()
  if (!legal.length && !SOURCE_CODE.public) return null
  return (
    <div className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-muted-foreground", className)} data-testid="instance-links">
      {legal.map(({ kind, href, title }) =>
        "external" in href ? (
          <a key={kind} href={href.external} className="hover:text-foreground">
            {title}
          </a>
        ) : (
          <Link key={kind} to={href.route} className="hover:text-foreground">
            {title}
          </Link>
        ),
      )}
      {SOURCE_CODE.public && <SourceCodeLink />}
    </div>
  )
}

export function SourceCodeLink() {
  return (
    <a href={SOURCE_CODE.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-[13px] hover:text-foreground" data-source-code>
      <GitHubMark className="size-4" />
      {m.source_code()}
    </a>
  )
}

/** The GitHub mark (lucide-react has no brand icons). */
export function GitHubMark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.53-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.7 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  )
}
