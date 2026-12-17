import { Link, useRouterState } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { HouseIcon, LayoutGridIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { instance } from "@/lib/instance"
import { sessionQuery } from "@/lib/session"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { CapMark, LogoMark } from "./logo"

// The 404 page (design canvas "404 · C Diamant"): a large 4◆4 whose zero is the mark in a dashed
// circle, the badge of a gem not earned yet, and the ways back. Unknown pages, unknown topics and
// collections and private or unknown profiles all show it, so a profile's page reveals nothing
// about whether the name exists; the Worker answers all of them with 404 (src/worker/seo/pages.ts).

/** The whole page with its own header and footer, for addresses outside the app layout. */
export function NotFoundPage() {
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex h-[60px] flex-none items-center justify-between gap-3 border-b px-[18px] md:px-6">
        <Link to="/" className="inline-flex min-w-0 items-center gap-2.5 font-semibold tracking-tight">
          <LogoMark className="size-7" />
          <span className="truncate">{instance.name}</span>
        </Link>
        <nav aria-label={m.landing_nav_label()} className="flex items-center gap-5 text-sm text-muted-foreground">
          <Link to="/topics" className="hover:text-foreground">
            {m.nav_topics()}
          </Link>
          <Link to="/dashboard" className="hover:text-foreground max-md:hidden">
            {m.nav_overview()}
          </Link>
        </nav>
      </header>
      <main className="flex flex-1 flex-col items-center justify-center px-[18px] py-12 md:px-12">
        <NotFoundContent />
      </main>
      <footer className="flex h-12 flex-none items-center justify-center border-t px-[18px] font-mono text-[11px] text-muted-foreground md:h-10 md:justify-between md:px-6">
        <span className="truncate" data-testid="not-found-path">
          404 · {pathname}
        </span>
        <span className="max-md:hidden">{typeof window === "undefined" ? "" : window.location.host}</span>
      </footer>
    </div>
  )
}

/** The page's content alone, for an unknown topic or collection inside the app layout. */
export function NotFoundContent({ className }: { className?: string }) {
  const { data: session } = useQuery(sessionQuery)
  const signedIn = !!session
  return (
    <div className={cn("flex w-full max-w-[640px] flex-col items-center gap-4 text-center", className)} data-testid="not-found">
      <div role="img" aria-label="404" className="flex items-center justify-center gap-2.5 text-[84px] leading-none font-semibold tracking-[-0.06em] md:gap-3.5 md:text-[112px]">
        <span aria-hidden="true">4</span>
        <span aria-hidden="true" className="inline-flex size-[92px] items-center justify-center rounded-full border border-dashed border-brand-line bg-brand-soft md:size-[120px]">
          <CapMark className="size-[66px] md:size-[86px]" />
        </span>
        <span aria-hidden="true">4</span>
      </div>
      <span className="inline-flex items-center gap-2 rounded-full border border-dashed px-3 py-[5px] text-xs text-muted-foreground">
        <span aria-hidden="true" className="size-2 rounded-full border-[1.5px] border-muted-foreground" />
        {m.not_found_badge()}
      </span>
      <h1 className="mt-1 text-[26px] leading-[1.15] font-semibold tracking-[-0.035em] md:text-[30px]">{m.not_found_heading()}</h1>
      <p className="max-w-[460px] text-[15px] leading-[1.55] text-muted-foreground">{m.not_found_text()}</p>
      <div className="flex w-full flex-col gap-2.5 pt-2 md:w-auto md:flex-row md:flex-wrap md:justify-center">
        <Button nativeButton={false} render={<Link to={signedIn ? "/dashboard" : "/"} />} className="h-11 rounded-[10px] px-[18px] font-semibold">
          <HouseIcon aria-hidden="true" />
          {m.not_found_home()}
        </Button>
        <Button nativeButton={false} render={<Link to="/topics" />} variant="outline" className="h-11 rounded-[10px] bg-card px-[18px]">
          <LayoutGridIcon aria-hidden="true" />
          {m.not_found_topics()}
        </Button>
      </div>
    </div>
  )
}
