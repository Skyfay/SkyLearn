import { Link, useMatches } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { LanguageSwitch } from "@/components/layout/language-switch"
import { LogoMark } from "@/components/layout/logo"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { m } from "@/paraglide/messages.js"

// Top bar: breadcrumb with the page title (from the route's staticData), theme, language and the
// main call to action. On phones the logo replaces the breadcrumb.
export function AppTopbar() {
  const matches = useMatches()
  const title = [...matches].reverse().find((match) => match.staticData.title)?.staticData.title?.()

  return (
    <header className="flex h-[60px] items-center justify-between gap-3 border-b px-4 md:px-7">
      <div className="hidden items-center gap-2 text-sm text-muted-foreground md:flex">
        <span>{m.app_name()}</span>
        <span aria-hidden="true">/</span>
        <span className="font-medium text-foreground">{title}</span>
      </div>
      <Link to="/dashboard" className="inline-flex items-center gap-2 font-semibold md:hidden">
        <LogoMark />
        {m.app_name()}
      </Link>
      <div className="flex items-center gap-2">
        <LanguageSwitch />
        <ThemeToggle />
        <Button nativeButton={false} render={<Link to="/learn" />} className="hidden h-9 rounded-[9px] px-3.5 font-semibold md:inline-flex">
          {m.start_session()}
        </Button>
      </div>
    </header>
  )
}
