import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ArrowLeftIcon } from "lucide-react"
import { ALL_LOCALES, type LegalKind } from "@shared/legal"
import { InstanceLinks } from "@/components/layout/instance-links"
import { LanguageSwitch } from "@/components/layout/language-switch"
import { LogoMark } from "@/components/layout/logo"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { Skeleton } from "@/components/ui/skeleton"
import { instance } from "@/lib/instance"
import { legalPageQuery } from "@/lib/legal"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { LegalMarkdown } from "./markdown"

const legalTitle: Record<LegalKind, () => string> = {
  privacy: m.legal_privacy,
  imprint: m.legal_imprint,
}

/** /privacy and /imprint: the page admins wrote, in the closest language. Public, no sign-in. */
export function LegalPageView({ kind }: { kind: LegalKind }) {
  const locale = getLocale()
  const { data: page, isPending } = useQuery(legalPageQuery(kind, locale))
  const date = page ? new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(new Date(page.updatedAt)) : null
  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex h-[60px] items-center justify-between gap-3 border-b px-5 md:px-8">
        <Link to="/" className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
          <LogoMark />
          {instance.name}
        </Link>
        <div className="flex items-center gap-2">
          <LanguageSwitch />
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[720px] flex-1 px-5 pt-8 pb-16 md:px-8">
        <button
          type="button"
          onClick={() => history.back()}
          className="mb-6 inline-flex cursor-pointer items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeftIcon aria-hidden="true" className="size-4" />
          {m.legal_back()}
        </button>
        <p className="mb-2 font-mono text-xs tracking-[0.08em] text-brand-text uppercase">{legalTitle[kind]()}</p>
        {isPending ? (
          <div className="flex flex-col gap-3">
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        ) : page ? (
          <article data-testid="legal-page">
            {page.locale !== locale && page.locale !== ALL_LOCALES && <p className="mb-6 rounded-lg border bg-card px-3 py-2 text-[13px] text-muted-foreground">{m.legal_other_language()}</p>}
            <LegalMarkdown>{page.body}</LegalMarkdown>
            {date && <p className="mt-10 text-[13px] text-muted-foreground">{m.legal_updated({ date })}</p>}
          </article>
        ) : (
          <p className="text-muted-foreground">{m.legal_missing()}</p>
        )}
      </main>
      <InstanceLinks className="justify-center px-5 pb-6" />
    </div>
  )
}
