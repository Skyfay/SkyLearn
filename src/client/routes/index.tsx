import { createFileRoute, Link, redirect } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { HeroQuiz } from "@/components/landing/hero-quiz"
import { OpenSource } from "@/components/landing/open-source"
import { ExampleStrip, Faq, Features, FinalCta, Footer, Mobile, StartButton, Topics } from "@/components/landing/sections"
import { LanguageSwitch } from "@/components/layout/language-switch"
import { LogoMark } from "@/components/layout/logo"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { Button } from "@/components/ui/button"
import { isRestricted, sessionQuery } from "@/lib/session"
import { m } from "@/paraglide/messages.js"
import { SOURCE_CODE } from "@shared/open-source"
import { brand, instance } from "@/lib/instance"
import { cn } from "@/lib/utils"

// Public start page, after the design board "Website Startseite" (former "Startseite V2"). Only on
// instances with LANDING_PAGE on; elsewhere "/" leads into the app (guests can learn there too).
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    if (!instance.landingPage) throw redirect({ to: "/dashboard", replace: true })
  },
  component: Landing,
})

const NAV = [
  ["#features", m.landing_nav_features],
  ["#topics", m.landing_nav_topics],
  ["#mobile", m.landing_nav_mobile],
  ["#open-source", m.landing_nav_open_source],
  ["#faq", m.landing_nav_faq],
] as const

function Landing() {
  return (
    <div className="min-h-svh">
      <Header />
      <main>
        <Hero />
        <ExampleStrip />
        <Features />
        <Topics />
        <Mobile />
        <OpenSource />
        <Faq />
        <FinalCta />
      </main>
      <Footer />
    </div>
  )
}

function Header() {
  const { data: session } = useQuery(sessionQuery)
  const signedIn = !!session && !isRestricted(session)
  return (
    <header className="sticky top-0 z-10 border-b bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-[60px] w-full max-w-[1200px] items-center justify-between gap-3 px-5 md:px-6">
        <a href="#top" className="inline-flex items-center gap-2.5 font-semibold tracking-[-0.02em]">
          <LogoMark />
          {instance.name}
        </a>
        <nav aria-label={m.landing_nav_label()} className="hidden gap-0.5 text-sm text-muted-foreground lg:flex">
          {NAV.map(([href, label]) => (
            <a key={href} href={href} className="rounded-lg px-3 py-2 hover:text-foreground">
              {label()}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-2">
          <LanguageSwitch />
          <ThemeToggle />
          {signedIn ? (
            <Button nativeButton={false} render={<Link to="/dashboard" />} className="h-9 rounded-[9px] px-3.5 font-semibold">
              {m.landing_open_app(brand)}
            </Button>
          ) : (
            <>
              <Button
                nativeButton={false}
                render={<Link to="/login" />}
                variant="outline"
                className="h-9 rounded-[9px] bg-card px-3.5"
              >
                {m.sign_in()}
              </Button>
              {/* On phones the hero's own button starts the registration, the header keeps sign-in. */}
              <Button
                nativeButton={false}
                render={<Link to="/login" search={{ tab: "register" }} />}
                className="hidden h-9 rounded-[9px] px-3.5 font-semibold min-[480px]:inline-flex"
              >
                {m.landing_start_free()}
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  )
}

function Hero() {
  return (
    <section id="top" className="relative scroll-mt-16 overflow-hidden border-b">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[20px_20px] [mask-image:linear-gradient(to_bottom,#000_40%,transparent)]"
      />
      <div className="relative mx-auto grid w-full max-w-[1200px] grid-cols-1 items-center gap-14 px-5 pt-14 pb-20 md:px-6 md:pt-20 lg:grid-cols-2">
        <div className="flex flex-col items-start gap-6">
          <HeroBadge />
          <h1 className="text-[52px] leading-none font-semibold tracking-[-0.05em] md:text-[68px]">
            {m.landing_title_1()}
            <br />
            {m.landing_title_2()}
          </h1>
          <p className="max-w-[480px] text-[17px] leading-[1.55] text-muted-foreground">{m.landing_lead(brand)}</p>
          <div className="flex flex-wrap gap-2.5">
            <StartButton />
            {instance.guestMode && (
              <Button
                nativeButton={false}
                render={<Link to="/dashboard" />}
                variant="outline"
                className="h-[46px] rounded-[10px] bg-card px-5 text-[15px]"
                data-testid="landing-try-guest"
              >
                {m.landing_try_guest()}
              </Button>
            )}
          </div>
          <dl className="mt-2 flex w-full flex-wrap gap-7 border-t pt-2">
            {(
              [
                [m.landing_fact_minutes, m.landing_fact_minutes_label],
                [m.landing_fact_modes, m.landing_fact_modes_label],
                [m.landing_fact_languages, m.landing_fact_languages_label],
              ] as const
            ).map(([value, label]) => (
              <div key={label()} className="flex flex-col-reverse gap-0.5 pt-4">
                <dt className="text-[13px] text-muted-foreground">{label()}</dt>
                <dd className="text-[22px] font-semibold tracking-[-0.03em]">{value()}</dd>
              </div>
            ))}
          </dl>
        </div>
        <HeroQuiz />
      </div>
    </section>
  )
}

/** "Open source" above the title; links to the repository once it is public. */
function HeroBadge() {
  const className = "inline-flex items-center gap-2 rounded-full border border-border-strong bg-card px-3 py-[5px] text-[13px] text-muted-foreground"
  const content = (
    <>
      <span className="size-[7px] rounded-full bg-primary" aria-hidden="true" />
      {m.landing_badge_open_source()}
    </>
  )
  return SOURCE_CODE.public ? (
    <a href={SOURCE_CODE.url} target="_blank" rel="noreferrer" className={cn(className, "hover:text-foreground")}>
      {content}
    </a>
  ) : (
    <span className={className}>{content}</span>
  )
}
