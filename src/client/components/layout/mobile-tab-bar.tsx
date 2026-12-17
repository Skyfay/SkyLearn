import { Link, useRouterState } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { BarChart3Icon, HomeIcon, LayoutGridIcon, ZapIcon } from "lucide-react"
import { isRestricted, overviewQuery, sessionQuery } from "@/lib/session"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

const tab = "flex flex-1 flex-col items-center gap-1 pt-2.5 text-[11px] text-muted-foreground [&_svg]:size-[22px]"
const activeTab = "font-semibold text-brand-text"

// Phone navigation from the design canvas: four tabs and the raised "learn" button in the middle.
// "Topics" and "Me" are pages of their own (the sidebar is not used on phones).
export function MobileTabBar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const on = (...paths: string[]) => paths.some((path) => pathname === path || pathname.startsWith(`${path}/`))

  return (
    <nav
      aria-label={m.nav_main()}
      className="fixed inset-x-0 bottom-0 z-20 flex h-[84px] border-t bg-sidebar px-2 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <Link to="/dashboard" className={cn(tab, on("/dashboard") && activeTab)}>
        <HomeIcon aria-hidden="true" />
        {m.nav_overview()}
      </Link>
      <Link to="/topics" className={cn(tab, on("/topics", "/collections") && activeTab)}>
        <LayoutGridIcon aria-hidden="true" />
        {m.nav_topics()}
      </Link>
      <Link
        to="/learn"
        aria-label={m.start_session()}
        className="-mt-[18px] flex size-16 flex-none items-center justify-center rounded-[20px] bg-primary text-primary-foreground shadow-[0_10px_30px_-10px_var(--brand-line)] [&_svg]:size-[26px]"
      >
        <ZapIcon aria-hidden="true" />
      </Link>
      <Link to="/stats" className={cn(tab, on("/stats") && activeTab)}>
        <BarChart3Icon aria-hidden="true" />
        {m.nav_statistics()}
      </Link>
      <Link to="/me" className={cn(tab, on("/me", "/settings", "/admin") && activeTab)} data-testid="tab-me">
        <MeAvatar active={on("/me", "/settings", "/admin")} />
        {m.nav_me()}
      </Link>
    </nav>
  )
}

/** The account's initial in a small circle, as on the design canvas. */
function MeAvatar({ active }: { active: boolean }) {
  const { data: session } = useQuery(sessionQuery)
  const signedIn = !!session && !isRestricted(session)
  const { data: overview } = useQuery({ ...overviewQuery, enabled: signedIn })
  const letter = signedIn ? (overview?.username ?? session.user.username ?? session.user.email).slice(0, 1) : "?"
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex size-6 items-center justify-center rounded-full border-[1.5px] text-[11px] font-bold uppercase",
        signedIn ? "bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground",
        active ? "border-primary" : signedIn ? "border-brand-line" : "border-border-strong",
      )}
    >
      {letter}
    </span>
  )
}
