import { Link } from "@tanstack/react-router"
import { Button } from "@/components/ui/button"
import type { ApiError } from "@/lib/api"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// Shared pieces of the admin pages.

const INACTIVE_AFTER_MS = 30 * 86_400_000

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

export function lastSeen(ms: number | null, now = Date.now()): string {
  if (ms === null) return m.admin_never()
  const days = Math.floor((now - ms) / 86_400_000)
  const format = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" })
  if (days < 1) return new Intl.DateTimeFormat(getLocale(), { hour: "2-digit", minute: "2-digit" }).format(new Date(ms))
  return format.format(-days, "day")
}

export function userStatus(user: { banned: boolean; setupDone: boolean; lastLoginAt: number | null }, now = Date.now()) {
  if (user.banned) return { label: m.admin_status_banned(), className: "border-destructive-line bg-destructive-soft text-destructive", id: "banned" }
  if (!user.setupDone) return { label: m.admin_status_setup(), className: "bg-secondary text-muted-foreground", id: "setup" }
  if (!user.lastLoginAt || now - user.lastLoginAt > INACTIVE_AFTER_MS) return { label: m.admin_status_inactive(), className: "bg-secondary text-muted-foreground", id: "inactive" }
  return { label: m.admin_status_active(), className: "border-success-line bg-success-soft text-success", id: "active" }
}

