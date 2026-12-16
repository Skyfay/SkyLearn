import { createFileRoute, Link } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import { LanguageSwitch } from "@/components/layout/language-switch"
import { LogoMark } from "@/components/layout/logo"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { m } from "@/paraglide/messages.js"

// Public start page. The full landing page of the design canvas comes later.
export const Route = createFileRoute("/")({
  component: Landing,
})

function Landing() {
  return (
    <div className="flex min-h-svh flex-col">
      <header className="mx-auto flex h-[60px] w-full max-w-[1180px] items-center justify-between px-5">
        <span className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
          <LogoMark />
          {m.app_name()}
        </span>
        <div className="flex items-center gap-2">
          <LanguageSwitch />
          <ThemeToggle />
          <Button nativeButton={false} render={<Link to="/login" />} variant="outline" className="h-9 rounded-[9px] bg-card px-3.5">
            {m.sign_in()}
          </Button>
        </div>
      </header>
      <main className="relative flex flex-1 items-center justify-center overflow-hidden px-5 py-20">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[16px_16px]"
        />
        <div className="relative flex max-w-xl flex-col items-center gap-6 text-center">
          <h1 className="text-5xl font-semibold tracking-[-0.04em] md:text-6xl">{m.landing_title()}</h1>
          <p className="text-lg text-muted-foreground">{m.landing_lead()}</p>
          <div className="flex flex-wrap justify-center gap-3">
            <Button nativeButton={false} render={<Link to="/login" />} className="h-11 rounded-[10px] px-[18px] font-semibold">
              {m.sign_in()}
            </Button>
            <Button nativeButton={false} render={<Link to="/dashboard" />} variant="outline" className="h-11 rounded-[10px] bg-card px-[18px]">
              {m.try_as_guest()}
            </Button>
          </div>
        </div>
      </main>
    </div>
  )
}
