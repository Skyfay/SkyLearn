import type { ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import type { ApiError } from "@/lib/api"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// Shared pieces of the admin pages.

const INACTIVE_AFTER_MS = 30 * 86_400_000

export const chip = "inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-medium"
export const tones = {
  ok: "border-success-line bg-success-soft text-success",
  bad: "border-destructive-line bg-destructive-soft text-destructive",
  brand: "border-brand-line bg-brand-soft text-brand-text",
  muted: "bg-secondary text-muted-foreground",
} as const
export type Tone = keyof typeof tones

export function Chip({ tone = "muted", children, className, testId, status }: { tone?: Tone; children: ReactNode; className?: string; testId?: string; status?: string }) {
  return (
    <span className={cn(chip, tones[tone], className)} data-testid={testId} data-status={status}>
      {children}
    </span>
  )
}

/** Title and lead of an admin page. */
export function AdminHeading({ title, lead, actions }: { title: string; lead?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="text-[26px] font-semibold tracking-[-0.03em] md:text-[28px]">{title}</h1>
        {lead && <p className="text-sm text-muted-foreground">{lead}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

export function Card({ title, action, children, testId, className }: { title?: string; action?: ReactNode; children: ReactNode; testId?: string; className?: string }) {
  return (
    <section className={cn("flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card", className)} data-testid={testId}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b px-5 py-3.5">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

/** The admin API refused: no second factor on a password admin, or something else. */
export function AdminProblem({ error }: { error: ApiError }) {
  if (error.code === "ADMIN_2FA_REQUIRED") {
    return (
      <section className="flex max-w-[620px] flex-col gap-3 rounded-2xl border border-brand-line bg-brand-soft p-6" data-testid="admin-2fa-required">
        <h1 className="text-[20px] font-semibold">{m.admin_2fa_required_title()}</h1>
        <p className="text-sm leading-[1.5] text-muted-foreground">{m.admin_2fa_required_text()}</p>
        <Button nativeButton={false} render={<Link to="/settings" />} className="h-10 self-start rounded-[10px] px-4 font-semibold">
          {m.admin_to_settings()}
        </Button>
      </section>
    )
  }
  return <p className="text-sm text-destructive">{m.admin_error()}</p>
}

export function formatDate(ms: number): string {
  return new Intl.DateTimeFormat(getLocale(), { day: "2-digit", month: "2-digit", year: "numeric" }).format(new Date(ms))
}

export function formatDateTime(ms: number): string {
  return new Intl.DateTimeFormat(getLocale(), { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(ms))
}

export function lastSeen(ms: number | null, now = Date.now()): string {
  if (ms === null) return m.admin_never()
  const days = Math.floor((now - ms) / 86_400_000)
  const format = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" })
  if (days < 1) return new Intl.DateTimeFormat(getLocale(), { hour: "2-digit", minute: "2-digit" }).format(new Date(ms))
  return format.format(-days, "day")
}

export function userStatus(user: { banned: boolean; setupDone: boolean; lastLoginAt: number | null }, now = Date.now()): { label: string; tone: Tone; id: string } {
  if (user.banned) return { label: m.admin_status_banned(), tone: "bad", id: "banned" }
  if (!user.setupDone) return { label: m.admin_status_setup(), tone: "muted", id: "setup" }
  if (!user.lastLoginAt || now - user.lastLoginAt > INACTIVE_AFTER_MS) return { label: m.admin_status_inactive(), tone: "muted", id: "inactive" }
  return { label: m.admin_status_active(), tone: "ok", id: "active" }
}

export function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex flex-none items-center justify-center rounded-full border border-brand-line bg-brand-soft font-semibold text-brand-text uppercase",
        size === "sm" ? "size-8 text-xs" : size === "md" ? "size-10 text-sm" : "size-14 text-lg",
      )}
    >
      {name.replace(/^@/, "").slice(0, 2)}
    </span>
  )
}

// ── Admin log entries ───────────────────────────────────────────────

interface LoggedAction {
  action: string
  detail: Record<string, unknown> | null
}

/** What an entry of the admin log did, as a short label with its colour. */
export function logAction(entry: LoggedAction): { label: string; tone: Tone } {
  switch (entry.action) {
    case "ban":
      return { label: m.admin_log_ban(), tone: "bad" }
    case "unban":
      return { label: m.admin_log_unban(), tone: "ok" }
    case "revoke_session":
      return { label: m.admin_log_revoke_session(), tone: "muted" }
    case "revoke_sessions":
      return { label: m.admin_log_revoke_sessions(), tone: "muted" }
    case "set_role":
      return { label: m.admin_log_set_role({ role: entry.detail?.role === "admin" ? m.admin_role_admin() : m.admin_role_user() }), tone: "brand" }
    case "delete_user":
      return { label: m.admin_log_delete_user(), tone: "bad" }
    case "edit_page":
      return { label: m.admin_log_edit_page(), tone: "muted" }
    case "test_mail":
      return entry.detail?.ok === false ? { label: m.admin_log_test_mail_failed(), tone: "bad" } : { label: m.admin_log_test_mail(), tone: "muted" }
    case "export_users":
      return { label: m.admin_log_export_users(), tone: "muted" }
    default:
      return { label: entry.action, tone: "muted" }
  }
}

/** The details of an entry in words (reason and end of a ban, the page that changed, ...). */
export function logDetail(entry: LoggedAction): string {
  const d = entry.detail ?? {}
  switch (entry.action) {
    case "ban": {
      const until = typeof d.expiresAt === "number" ? m.admin_banned_until({ date: formatDate(d.expiresAt) }) : m.admin_banned_forever()
      return typeof d.reason === "string" && d.reason ? `${until} · ${m.admin_banned_reason({ reason: d.reason })}` : until
    }
    case "edit_page": {
      const page = d.kind === "imprint" ? m.legal_imprint() : m.legal_privacy()
      // A link (detail.link) or a text in one language, "*" for every language.
      const where = "link" in d ? (typeof d.link === "string" ? d.link : m.admin_legal_mode_link()) : d.locale === "*" ? m.admin_legal_all_languages() : String(d.locale ?? "").toUpperCase()
      const text = `${page} · ${where}`
      return d.removed ? `${text} · ${m.admin_log_removed()}` : text
    }
    case "test_mail":
      return typeof d.provider === "string" ? d.provider : ""
    case "export_users":
      return typeof d.rows === "number" ? m.admin_log_rows({ count: d.rows }) : ""
    default:
      return ""
  }
}
