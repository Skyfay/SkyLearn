import { Link, useMatches } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { Button } from "@/components/ui/button"
import { LanguageSwitch } from "@/components/layout/language-switch"
import { LogoMark } from "@/components/layout/logo"
import { NotificationBell } from "@/components/layout/notification-bell"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { isRestricted, sessionQuery } from "@/lib/session"
import { m } from "@/paraglide/messages.js"
import { instance } from "@/lib/instance"

// Top bar: breadcrumb with the page title (from the route's staticData), theme, language and the
// main call to action; the notification bell for signed-in users. On phones the logo replaces
// the breadcrumb.
export function AppTopbar() {
  const matches = useMatches()
  const { data: session } = useQuery(sessionQuery)
  const signedIn = Boolean(session && !isRestricted(session))
  const title = [...matches].reverse().find((match) => match.staticData.title)?.staticData.title?.()

  return (
    <header className="flex h-[60px] items-center justify-between gap-3 border-b px-4 md:px-7">
      <div className="hidden items-center gap-2 text-sm text-muted-foreground md:flex">
        <span>{instance.name}</span>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-foreground">{title}</span>
      </div>
      <Link to="/dashboard" className="inline-flex items-center gap-2 font-semibold md:hidden">
        <LogoMark />
        {instance.name}
      </Link>
      <div className="flex items-center gap-2">
        <NotificationBell signedIn={signedIn} />
        <LanguageSwitch />
        <ThemeToggle />
        <Button nativeButton={false} render={<Link to="/learn" />} className="hidden h-9 rounded-[9px] px-3.5 font-semibold md:inline-flex">
          {m.start_session()}
        </Button>
      </div>
    </header>
  )
}
