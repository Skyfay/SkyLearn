import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { SOURCE_CODE } from "@shared/open-source"
import { InstanceLinks, SourceCodeLink } from "@/components/layout/instance-links"
import { LanguageSwitch } from "@/components/layout/language-switch"
import { LogoMark } from "@/components/layout/logo"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { instance } from "@/lib/instance"

// Frame of the sign-in, recovery and setup pages (design board R3-Login): the form column on the
// left, a dotted panel with a sample card on the right (desktop only).
export function AuthShell({ children, panel = true }: { children: ReactNode; panel?: boolean }) {
  return (
    <div className={cn("grid min-h-svh", panel && "lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]")}>
      <div className="flex min-w-0 flex-col">
        <header className="flex h-[60px] items-center justify-between gap-3 px-5 md:px-8">
          <Link to="/" className="inline-flex items-center gap-2.5 font-semibold tracking-tight">
            <LogoMark />
            {instance.name}
          </Link>
          <div className="flex items-center gap-2">
            <LanguageSwitch />
            <ThemeToggle />
          </div>
        </header>
        <main className="flex flex-1 items-start justify-center px-5 pt-6 pb-12 md:items-center md:px-8">
          <div className="w-full max-w-[400px]">{children}</div>
        </main>
        <InstanceLinks className="justify-center px-5 pb-6 md:px-8 lg:[&_[data-source-code]]:hidden" />
      </div>
      {panel && <AuthPanel />}
    </div>
  )
}

function AuthPanel() {
  return (
    <aside className="relative hidden overflow-hidden border-l bg-sidebar lg:flex lg:flex-col lg:justify-between lg:p-10">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(var(--dots)_1px,transparent_1px)] bg-size-[16px_16px]"
      />
      <p className="relative max-w-[420px] text-[26px] leading-tight font-semibold tracking-[-0.02em]">{m.auth_panel_title()}</p>

      <div className="relative mx-auto w-full max-w-[380px]" aria-hidden="true">
        <div className="mb-3 flex items-center justify-between font-mono text-[11px] text-muted-foreground">
          <span>{m.auth_panel_streak()}</span>
          <span>{m.auth_panel_due()}</span>
        </div>
        <div className="rounded-2xl border bg-card p-6 shadow-card">
          <p className="font-mono text-[11px] tracking-[0.06em] text-brand-text uppercase">{m.auth_panel_topic()}</p>
          <p className="mt-4 text-lg font-semibold tracking-tight">{m.auth_panel_question()}</p>
          <div className="mt-5 rounded-xl border border-brand-line bg-brand-soft px-4 py-3">
            <p className="text-base font-semibold">{m.auth_panel_answer()}</p>
            <p className="text-[13px] text-muted-foreground">{m.auth_panel_hint()}</p>
          </div>
          <div className="mt-5 grid grid-cols-4 gap-2 text-center text-[13px] font-medium">
            {[m.rating_again(), m.rating_hard(), m.rating_good(), m.rating_easy()].map((label, index) => (
              <span
                key={label}
                className={cn("rounded-lg border py-2", index === 2 ? "border-brand-line bg-brand-soft text-brand-text" : "text-muted-foreground")}
              >
                {label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* The source code link, like the start page footer; empty until the repository is public. */}
      <div className="relative min-h-5 text-muted-foreground">{SOURCE_CODE.public && <SourceCodeLink />}</div>
    </aside>
  )
}

/** Error line under a form; announced to screen readers. */
export function FormError({ children }: { children: ReactNode }) {
  if (!children) return null
  return (
    <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-[13px] text-destructive">
      {children}
    </p>
  )
}

/** Divider with a short label in the middle ("or with email"). */
export function Divider({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 text-[12px] text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      {label}
      <span className="h-px flex-1 bg-border" />
    </div>
  )
}

/** Label above an input, the input full width and 44 px high (touch target). */
export function Field({ id, label, children, hint }: { id: string; label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium">
        {label}
      </label>
      {children}
      {hint}
    </div>
  )
}

export const inputClass = "h-11 rounded-[10px] px-3 text-[15px]"
export const buttonClass = "h-11 w-full rounded-[10px] text-[15px] font-semibold"
