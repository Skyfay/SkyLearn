import { Link, useMatches } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { PanelLeftCloseIcon, PanelLeftOpenIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useSidebar } from "@/components/ui/sidebar"
import { LanguageSwitch } from "@/components/layout/language-switch"
import { LogoMark } from "@/components/layout/logo"
import { SearchIconButton } from "@/components/layout/search-dialog"
import { NotificationBell } from "@/components/layout/notification-bell"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { isRestricted, sessionQuery } from "@/lib/session"
import { m } from "@/paraglide/messages.js"
import { instance } from "@/lib/instance"

// Top bar: the sidebar toggle and the breadcrumb with the page title (from the route's staticData), theme, language and the
// main call to action; the notification bell for signed-in users. On phones the logo replaces
// the breadcrumb and a magnifier opens the search.
export function AppTopbar() {
  const matches = useMatches()
  const { data: session } = useQuery(sessionQuery)
  const signedIn = Boolean(session && !isRestricted(session))
  const { toggleSidebar, state } = useSidebar()
  const collapsed = state === "collapsed"
  const title = [...matches].reverse().find((match) => match.staticData.title)?.staticData.title?.()

  return (
    <header className="flex h-[60px] items-center justify-between gap-3 border-b px-4 md:px-7">
      <div className="hidden items-center gap-2 text-sm text-muted-foreground md:flex">
        {/* Phones have the tab bar instead of the sidebar, so the toggle is for wide screens only. */}
        <Button
          variant="ghost"
          size="icon"
          className="mr-1 -ml-2 size-8 rounded-lg text-muted-foreground hover:text-foreground aria-expanded:bg-transparent aria-expanded:text-muted-foreground aria-expanded:hover:bg-muted aria-expanded:hover:text-foreground"
          onClick={toggleSidebar}
          aria-label={m.sidebar_toggle()}
          aria-expanded={!collapsed}
          data-testid="sidebar-toggle"
        >
          {collapsed ? <PanelLeftOpenIcon /> : <PanelLeftCloseIcon />}
        </Button>
        <span>{instance.name}</span>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-foreground">{title}</span>
      </div>
      <Link to="/dashboard" className="inline-flex items-center gap-2 font-semibold md:hidden">
        <LogoMark />
        {instance.name}
      </Link>
      <div className="flex items-center gap-2">
        {/* Wide screens have the search under the logo in the sidebar. */}
        <SearchIconButton className="md:hidden" />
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
