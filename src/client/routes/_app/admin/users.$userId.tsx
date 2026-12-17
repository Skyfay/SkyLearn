import { useState, type ReactNode } from "react"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { ArrowLeftIcon, KeyRoundIcon, LockIcon, MonitorSmartphoneIcon, ShieldCheckIcon, LinkIcon, ListChecksIcon } from "lucide-react"
import { gemTier, GEM_THRESHOLDS, type GemTier } from "@shared/awards"
import { streak } from "@shared/learning/streak"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { AdminProblem, formatDate, lastSeen, userStatus } from "@/components/admin/common"
import { Gem, gemName } from "@/components/awards/gem"
import { adminAction, adminUserQuery, describeAgent, type AdminAction, type AdminUserDetail } from "@/lib/admin"
import type { ApiError } from "@/lib/api"
import { today } from "@/lib/learning/stats"
import { signOut } from "@/lib/session"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { oidcProviderName } from "@/lib/oidc"

// One account in the admin area (design canvas "Admin · Nutzer-Detail"): status and actions (ban,
// delete with the email as confirmation), sign-in methods, active sessions, usage totals, the
// admin log of this account and its role.
export const Route = createFileRoute("/_app/admin/users/$userId")({
  component: UserDetailPage,
})

const chip = "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium"

function UserDetailPage() {
  const { userId } = Route.useParams()
  const user = useQuery(adminUserQuery(userId))
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(null)
  const [reauth, setReauth] = useState(false)

  if (user.error) {
    const error = user.error as unknown as ApiError
    if (error.code === "NOT_FOUND") return <NotFound />
    return <AdminProblem error={error} />
  }
  if (!user.data) return <p className="text-sm text-muted-foreground" role="status">{m.session_loading()}</p>
  const data = user.data

  const run = async (action: AdminAction, body?: Record<string, unknown>): Promise<boolean> => {
    setProblem(null)
    const error = await adminAction(data.id, action, body)
    if (error) {
      if (error.code === "SESSION_NOT_FRESH") setReauth(true)
      else setProblem(actionError(error))
      return false
    }
    await queryClient.invalidateQueries({ queryKey: ["admin"] })
    return true
  }

  const status = userStatus(data)
  const name = data.username ? `@${data.username}` : data.email
  const locked = data.isSelf

  return (
    <div className="flex flex-col gap-5">
      <Link to="/admin" className="inline-flex items-center gap-1.5 self-start text-[13px] text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon aria-hidden="true" className="size-4" />
        {m.admin_back()}
      </Link>

      <div className="flex flex-wrap items-center gap-4">
        <span aria-hidden="true" className="inline-flex size-14 flex-none items-center justify-center rounded-full border border-brand-line bg-brand-soft text-lg font-semibold text-brand-text uppercase">
          {(data.username ?? data.email).slice(0, 2)}
        </span>
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-[26px] font-semibold tracking-[-0.03em]">{name}</h1>
            <span className={cn(chip, status.className)} data-testid="admin-user-status" data-status={status.id}>
              {status.label}
            </span>
          </div>
          <span className="text-[13px] break-all text-muted-foreground">{m.admin_user_meta({ email: data.email, id: data.id, date: formatDate(data.createdAt) })}</span>
          {data.banned && (
            <span className="text-[13px] text-destructive">
              {data.banExpires ? m.admin_banned_until({ date: formatDate(data.banExpires) }) : m.admin_banned_forever()}
              {data.banReason && ` · ${m.admin_banned_reason({ reason: data.banReason })}`}
            </span>
          )}
        </div>
        {!locked && (
          <div className="flex flex-wrap gap-2">
            {data.banned ? (
              <Button variant="outline" className="h-10 rounded-[10px] bg-transparent px-4" onClick={() => void run("unban")}>
                {m.admin_unban()}
              </Button>
            ) : (
              <BanDialog name={name} disabled={data.role === "admin" || data.fixedAdmin} onBan={(body) => run("ban", body)} />
            )}
            <DeleteDialog name={name} email={data.email} disabled={data.role === "admin" || data.fixedAdmin} onDelete={(email) => run("delete", { email })} />
          </div>
        )}
      </div>
      {locked && <p className="text-[13px] text-muted-foreground">{m.admin_self()}</p>}
      {!locked && (data.role === "admin" || data.fixedAdmin) && <p className="text-[13px] text-muted-foreground">{m.admin_target_admin()}</p>}
      {problem && (
        <p className="text-[13px] text-destructive" role="alert">
          {problem}
        </p>
      )}
      <ReauthDialog open={reauth} onOpenChange={setReauth} userId={data.id} />

      <div className="grid items-start gap-4 lg:grid-cols-[1.25fr_1fr]">
        <div className="flex flex-col gap-4">
          <Security data={data} />
          <Sessions data={data} locked={locked} onEnd={(sessionId) => run("revoke-sessions", sessionId ? { sessionId } : {})} />
        </div>
        <div className="flex flex-col gap-4">
          <Usage data={data} />
          <AuditLog data={data} />
          <Role data={data} locked={locked} onChange={(role) => run("role", { role })} />
        </div>
      </div>
    </div>
  )
}

function actionError(error: ApiError): string {
  switch (error.code) {
    case "CONFIRMATION_MISMATCH":
      return m.admin_mismatch()
    case "TARGET_IS_ADMIN":
    case "FIXED_ADMIN":
      return m.admin_target_admin()
    case "NOT_ON_YOURSELF":
      return m.admin_self()
    case "LAST_ADMIN":
      return m.admin_last_admin()
    case "NOT_FOUND":
      return m.admin_not_found()
    default:
      return m.admin_error()
  }
}

function NotFound() {
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground" data-testid="admin-user-missing">
        {m.admin_not_found()}
      </p>
      <Link to="/admin" className="text-sm text-brand-text hover:underline">
        {m.admin_back()}
      </Link>
    </div>
  )
}

function Card({ title, action, children, testId }: { title: string; action?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card" data-testid={testId}>
      <div className="flex items-center justify-between gap-3 border-b px-5 py-3.5">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  )
}

function Row({ icon, title, text, value, tone = "muted" }: { icon: ReactNode; title: string; text: string; value: string; tone?: "ok" | "bad" | "muted" }) {
  return (
    <div className="flex items-center gap-3 px-5 py-3 [&:not(:last-child)]:border-b">
      <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[9px] border bg-secondary text-muted-foreground [&>svg]:size-4">
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{text}</span>
      </div>
      <span
        className={cn(
          chip,
          tone === "ok" ? "border-success-line bg-success-soft text-success" : tone === "bad" ? "border-destructive-line bg-destructive-soft text-destructive" : "bg-secondary text-muted-foreground",
        )}
      >
        {value}
      </span>
    </div>
  )
}

function Security({ data }: { data: AdminUserDetail }) {
  const s = data.security
  const unprotected = !!s.password && !s.twoFactor
  return (
    <Card title={m.admin_security()} testId="admin-security">
      <Row
        icon={<KeyRoundIcon />}
        title={m.admin_security_password()}
        text={s.password ? m.admin_password_set({ date: formatDate(s.password.setAt) }) : m.admin_not_set()}
        value={s.password ? m.admin_on() : m.admin_none()}
        tone={s.password ? "ok" : "muted"}
      />
      <Row
        icon={<ShieldCheckIcon />}
        title={m.admin_security_totp()}
        text={s.twoFactor ? m.admin_on() : m.admin_off()}
        value={s.twoFactor ? m.admin_on() : unprotected ? `⚠ ${m.admin_2fa_none()}` : m.admin_off()}
        tone={s.twoFactor ? "ok" : unprotected ? "bad" : "muted"}
      />
      <Row
        icon={<LockIcon />}
        title={m.admin_security_passkeys()}
        text={s.passkeys ? m.admin_count_saved({ count: s.passkeys }) : m.admin_none()}
        value={String(s.passkeys)}
        tone={s.passkeys ? "ok" : "muted"}
      />
      <Row
        icon={<LinkIcon />}
        title={m.admin_security_providers()}
        text={s.providers.length ? s.providers.map(oidcProviderName).join(", ") : m.admin_not_linked()}
        value={String(s.providers.length)}
        tone={s.providers.length ? "ok" : "muted"}
      />
      <Row icon={<ListChecksIcon />} title={m.admin_security_recovery()} text={m.admin_recovery_left({ count: s.recoveryCodes })} value={String(s.recoveryCodes)} />
    </Card>
  )
}

function Sessions({ data, locked, onEnd }: { data: AdminUserDetail; locked: boolean; onEnd: (sessionId: string | null) => Promise<boolean> }) {
  return (
    <Card
      title={m.admin_sessions()}
      testId="admin-sessions"
      action={
        !locked &&
        data.sessions.length > 0 && (
          <Button variant="outline" className="h-8 rounded-[8px] bg-transparent px-3 text-[13px]" onClick={() => void onEnd(null)}>
            {m.admin_end_all()}
          </Button>
        )
      }
    >
      {data.sessions.length === 0 && <p className="px-5 py-4 text-[13px] text-muted-foreground">{m.admin_no_sessions()}</p>}
      {data.sessions.map((session) => (
        <div key={session.id} className="flex items-center gap-3 px-5 py-3 [&:not(:last-child)]:border-b" data-testid="admin-session">
          <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[9px] border bg-secondary text-muted-foreground">
            <MonitorSmartphoneIcon className="size-4" />
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="truncate text-sm font-medium">{describeAgent(session.userAgent) ?? "–"}</span>
            <span className="text-xs text-muted-foreground">{m.admin_session_meta({ date: formatDate(session.createdAt), last: lastSeen(session.lastSeenAt) })}</span>
          </div>
          {!locked && (
            <Button variant="outline" className="h-8 rounded-[8px] bg-transparent px-3 text-[13px]" onClick={() => void onEnd(session.id)}>
              {m.admin_end()}
            </Button>
          )}
        </div>
      ))}
    </Card>
  )
}

function Usage({ data }: { data: AdminUserDetail }) {
  const run = streak(data.usage.activeDates, today())
  const gems = GEM_THRESHOLDS.map((_, i) => (5 - i) as GemTier).map((tier) => ({ tier, count: data.usage.bestScores.filter((score) => gemTier(score) === tier).length }))
  const figures = [
    { value: new Intl.NumberFormat(getLocale()).format(data.usage.cardsLearned), label: m.admin_usage_cards() },
    { value: new Intl.NumberFormat(getLocale()).format(data.usage.sessions), label: m.admin_usage_sessions() },
    { value: m.dashboard_days({ count: run.current }), label: m.admin_usage_streak() },
  ]
  return (
    <Card title={m.admin_usage()} testId="admin-usage">
      <dl className="grid grid-cols-3 gap-2 px-5 pt-4">
        {figures.map((f) => (
          <div key={f.label} className="flex flex-col gap-0.5">
            <dd className="text-[22px] font-semibold tracking-[-0.03em]">{f.value}</dd>
            <dt className="order-last text-xs text-muted-foreground">{f.label}</dt>
          </div>
        ))}
      </dl>
      <ul className="flex flex-wrap gap-3 px-5 pt-4" aria-label={m.gem_shelf()}>
        {gems.map((g) => (
          <li key={g.tier} className="flex items-center gap-1.5 font-mono text-[13px]" title={gemName(g.tier)}>
            <Gem tier={g.count ? g.tier : 0} size={22} label={`${gemName(g.tier)}: ${g.count}`} />
            {g.count}
          </li>
        ))}
      </ul>
      <p className="px-5 pt-3 pb-4 text-xs text-muted-foreground">{m.admin_usage_note()}</p>
    </Card>
  )
}

function logText(entry: AdminUserDetail["audit"][number]): string {
  switch (entry.action) {
    case "ban":
      return m.admin_log_ban()
    case "unban":
      return m.admin_log_unban()
    case "revoke_session":
      return m.admin_log_revoke_session()
    case "revoke_sessions":
      return m.admin_log_revoke_sessions()
    case "set_role":
      return m.admin_log_set_role({ role: entry.detail?.role === "admin" ? m.admin_role_admin() : m.admin_role_user() })
    default:
      return entry.action
  }
}

function AuditLog({ data }: { data: AdminUserDetail }) {
  const when = new Intl.DateTimeFormat(getLocale(), { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
  return (
    <Card title={m.admin_log()} testId="admin-log">
      <ul className="flex flex-col">
        {data.audit.map((entry) => (
          <li key={entry.id} className="flex flex-col px-5 py-2.5 [&:not(:last-child)]:border-b" data-action={entry.action}>
            <span className="text-sm font-medium">{logText(entry)}</span>
            <span className="text-xs text-muted-foreground">{m.admin_log_by({ name: entry.actor ? `@${entry.actor}` : "–", date: when.format(new Date(entry.createdAt)) })}</span>
          </li>
        ))}
        <li className="flex flex-col px-5 py-2.5">
          <span className="text-sm font-medium">{m.admin_account_created()}</span>
          <span className="text-xs text-muted-foreground">{when.format(new Date(data.createdAt))}</span>
        </li>
      </ul>
      {data.audit.length === 0 && <p className="px-5 pb-3 text-xs text-muted-foreground">{m.admin_log_empty()}</p>}
    </Card>
  )
}

function Role({ data, locked, onChange }: { data: AdminUserDetail; locked: boolean; onChange: (role: "user" | "admin") => Promise<boolean> }) {
  const role = data.fixedAdmin ? "admin" : data.role
  const disabled = locked || data.fixedAdmin
  return (
    <Card title={m.admin_role()} testId="admin-role">
      <div className="flex flex-col gap-2 px-5 py-4">
        <div role="radiogroup" aria-label={m.admin_role()} className="flex gap-0.5 self-start rounded-[10px] bg-secondary p-[3px] text-[13px]">
          {(["user", "admin"] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={role === id}
              disabled={disabled}
              onClick={() => role !== id && void onChange(id)}
              className={cn("h-[30px] cursor-pointer rounded-lg px-4 disabled:cursor-not-allowed", role === id ? "bg-card text-foreground shadow-card" : "text-muted-foreground")}
            >
              {id === "admin" ? m.admin_role_admin() : m.admin_role_user()}
            </button>
          ))}
        </div>
        {data.fixedAdmin && <span className="text-xs text-muted-foreground">{m.admin_role_fixed()}</span>}
      </div>
    </Card>
  )
}

const BAN_DAYS = [null, 7, 30] as const

function BanDialog({ name, disabled, onBan }: { name: string; disabled: boolean; onBan: (body: { reason?: string; days?: number | null }) => Promise<boolean> }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [days, setDays] = useState<number | null>(null)
  return (
    <>
      <Button variant="outline" className="h-10 rounded-[10px] bg-transparent px-4" disabled={disabled} onClick={() => setOpen(true)}>
        {m.admin_ban()}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.admin_ban_title({ name })}</AlertDialogTitle>
            <AlertDialogDescription>{m.admin_ban_text()}</AlertDialogDescription>
          </AlertDialogHeader>
          <label className="flex flex-col gap-1.5 text-sm">
            {m.admin_ban_reason()}
            <Input value={reason} maxLength={200} onChange={(event) => setReason(event.target.value)} className="h-10" name="reason" />
          </label>
          <fieldset className="flex flex-col gap-1.5 text-sm">
            <legend className="mb-1.5">{m.admin_ban_duration()}</legend>
            <div className="flex flex-wrap gap-2">
              {BAN_DAYS.map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  aria-pressed={days === value}
                  onClick={() => setDays(value)}
                  className={cn("h-9 cursor-pointer rounded-[9px] border px-3 text-[13px]", days === value ? "border-brand-line bg-brand-soft text-brand-text" : "bg-card")}
                >
                  {value === null ? m.admin_ban_forever() : m.admin_ban_days({ count: value })}
                </button>
              ))}
            </div>
          </fieldset>
          <AlertDialogFooter>
            <AlertDialogCancel>{m.common_cancel()}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                if (await onBan({ ...(reason.trim() ? { reason: reason.trim() } : {}), days })) setOpen(false)
              }}
            >
              {m.admin_ban()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function DeleteDialog({ name, email, disabled, onDelete }: { name: string; email: string; disabled: boolean; onDelete: (email: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState("")
  const navigate = useNavigate()
  return (
    <>
      <Button variant="destructive" className="h-10 rounded-[10px] px-4" disabled={disabled} onClick={() => setOpen(true)}>
        {m.admin_delete()}
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{m.admin_delete_title({ name })}</AlertDialogTitle>
            <AlertDialogDescription>{m.admin_delete_text()}</AlertDialogDescription>
          </AlertDialogHeader>
          <Input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder={email} aria-label={m.admin_delete_text()} className="h-10" name="confirm-email" autoComplete="off" />
          <AlertDialogFooter>
            <AlertDialogCancel>{m.common_cancel()}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={typed.trim().toLowerCase() !== email}
              onClick={async () => {
                if (await onDelete(typed)) {
                  setOpen(false)
                  await navigate({ to: "/admin" })
                } else setOpen(false)
              }}
            >
              {m.admin_delete_confirm()}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

function ReauthDialog({ open, onOpenChange, userId }: { open: boolean; onOpenChange: (open: boolean) => void; userId: string }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{m.reauth_title()}</AlertDialogTitle>
          <AlertDialogDescription>{m.admin_reauth_text()}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{m.common_cancel()}</AlertDialogCancel>
          <AlertDialogAction
            onClick={async () => {
              await signOut(queryClient)
              await navigate({ to: "/login", search: { redirect: `/admin/users/${userId}` } })
            }}
          >
            {m.reauth_button()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
