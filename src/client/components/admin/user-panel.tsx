import { useState, type ReactNode } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { BanIcon, CheckIcon, KeyRoundIcon, LinkIcon, ListChecksIcon, LockIcon, LogOutIcon, MonitorSmartphoneIcon, ShieldCheckIcon, Trash2Icon, XIcon } from "lucide-react"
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
import { AdminProblem, Avatar, Chip, formatDate, formatDateTime, lastSeen, logAction, logDetail, userStatus, type Tone } from "@/components/admin/common"
import { Gem, gemName } from "@/components/awards/gem"
import { adminAction, adminUserQuery, describeAgent, type AdminAction, type AdminUserDetail } from "@/lib/admin"
import type { ApiError } from "@/lib/api"
import { today } from "@/lib/learning/stats"
import { oidcProviderName } from "@/lib/oidc"
import { signOut } from "@/lib/session"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// One account in the admin area (design canvas "Admin 2", side panel): status, the actions (ban,
// end sessions, role, delete with the email as confirmation), sign-in methods, sessions, usage
// totals and the admin log of this account. Beside the user list on wide screens, on its own on
// narrow ones. Admins see totals only, never single answers.

export function UserPanel({ userId, onClose }: { userId: string; onClose: () => void }) {
  const user = useQuery(adminUserQuery(userId))
  const queryClient = useQueryClient()
  const [problem, setProblem] = useState<string | null>(null)
  const [reauth, setReauth] = useState(false)

  if (user.error) {
    const error = user.error as unknown as ApiError
    if (error.code === "NOT_FOUND") {
      return (
        <Shell onClose={onClose}>
          <p className="px-5 py-6 pr-14 text-sm text-muted-foreground" data-testid="admin-user-missing">
            {m.admin_not_found()}
          </p>
        </Shell>
      )
    }
    return <AdminProblem error={error} />
  }
  if (!user.data) {
    return (
      <Shell onClose={onClose}>
        <p className="px-5 py-6 text-sm text-muted-foreground" role="status">
          {m.session_loading()}
        </p>
      </Shell>
    )
  }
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
  const isAdmin = data.role === "admin" || data.fixedAdmin

  return (
    <Shell onClose={onClose}>
      <div className="flex flex-col gap-4 border-b px-5 pt-5 pb-4">
        <div className="flex items-center gap-3 pr-10">
          <Avatar name={data.username ?? data.email} size="lg" />
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-[20px] font-semibold tracking-[-0.02em] break-all">{name}</h2>
              <Chip tone={status.tone} testId="admin-user-status" status={status.id}>
                {status.label}
              </Chip>
              {isAdmin && <Chip tone="brand">{m.admin_role_admin()}</Chip>}
            </div>
            <span className="text-[13px] break-all text-muted-foreground">{m.admin_user_meta({ email: data.email, date: formatDate(data.createdAt) })}</span>
          </div>
        </div>
        {data.banned && (
          <p className="rounded-[10px] bg-destructive-soft px-3 py-2 text-[13px] text-destructive" data-testid="admin-ban-note">
            {data.banExpires ? m.admin_banned_until({ date: formatDate(data.banExpires) }) : m.admin_banned_forever()}
            {data.banReason && ` · ${m.admin_banned_reason({ reason: data.banReason })}`}
          </p>
        )}
        {locked ? (
          <p className="text-[13px] text-muted-foreground">{m.admin_self()}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2">
              {data.banned ? (
                <Button variant="outline" className="h-10 rounded-[10px] bg-transparent" onClick={() => void run("unban")}>
                  <CheckIcon aria-hidden="true" />
                  {m.admin_unban()}
                </Button>
              ) : (
                <BanDialog name={name} disabled={isAdmin} onBan={(body) => run("ban", body)} />
              )}
              <Button variant="outline" className="h-10 rounded-[10px] bg-transparent" disabled={!data.sessions.length} onClick={() => void run("revoke-sessions", {})}>
                <LogOutIcon aria-hidden="true" />
                {m.admin_end_all()}
              </Button>
            </div>
            {isAdmin && <p className="text-[13px] text-muted-foreground">{m.admin_target_admin()}</p>}
          </>
        )}
        <Role data={data} locked={locked} onChange={(role) => run("role", { role })} />
        {problem && (
          <p className="text-[13px] text-destructive" role="alert">
            {problem}
          </p>
        )}
        <ReauthDialog open={reauth} onOpenChange={setReauth} userId={data.id} />
      </div>

      <Security data={data} />
      <Sessions data={data} locked={locked} onEnd={(sessionId) => run("revoke-sessions", { sessionId })} />
      <Usage data={data} />
      <AuditLog data={data} />
      {!locked && (
        <Section title={m.admin_danger()}>
          <div className="flex flex-col gap-2 px-5 pb-5">
            <DeleteDialog name={name} email={data.email} disabled={isAdmin} onDelete={(email) => run("delete", { email })} onDeleted={onClose} />
            <span className="text-xs text-muted-foreground">{m.admin_delete_hint()}</span>
          </div>
        </Section>
      )}
    </Shell>
  )
}

function Shell({ onClose, children }: { onClose: () => void; children: ReactNode }) {
  return (
    <section aria-label={m.admin_user_panel()} className="relative flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card" data-testid="admin-user-panel">
      <Button variant="ghost" size="icon" className="absolute top-3 right-3 size-10 rounded-[9px] text-muted-foreground" onClick={onClose} aria-label={m.admin_close_panel()}>
        <XIcon aria-hidden="true" />
      </Button>
      {children}
    </section>
  )
}

function Section({ title, action, children, testId }: { title: string; action?: ReactNode; children: ReactNode; testId?: string }) {
  return (
    <div className="flex flex-col border-b last:border-b-0" data-testid={testId}>
      <div className="flex min-h-11 items-center justify-between gap-3 px-5 pt-3 pb-1">
        <h3 className="font-mono text-[11px] tracking-[0.06em] text-muted-foreground-2 uppercase">{title}</h3>
        {action}
      </div>
      {children}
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

function Row({ icon, title, text, value, tone = "muted" }: { icon: ReactNode; title: string; text: string; value: string; tone?: Tone }) {
  return (
    <div className="flex items-center gap-3 px-5 py-2.5">
      <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[9px] border bg-secondary text-muted-foreground [&>svg]:size-4">
        {icon}
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-sm font-medium">{title}</span>
        <span className="text-xs text-muted-foreground">{text}</span>
      </div>
      <Chip tone={tone}>{value}</Chip>
    </div>
  )
}

function Security({ data }: { data: AdminUserDetail }) {
  const s = data.security
  const unprotected = !!s.password && !s.twoFactor
  return (
    <Section title={m.admin_security()} testId="admin-security">
      <div className="pb-2">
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
      </div>
    </Section>
  )
}

function Sessions({ data, locked, onEnd }: { data: AdminUserDetail; locked: boolean; onEnd: (sessionId: string) => Promise<boolean> }) {
  return (
    <Section title={m.admin_sessions()} testId="admin-sessions">
      <div className="pb-2">
        {data.sessions.length === 0 && <p className="px-5 pb-2 text-[13px] text-muted-foreground">{m.admin_no_sessions()}</p>}
        {data.sessions.map((session) => (
          <div key={session.id} className="flex items-center gap-3 px-5 py-2.5" data-testid="admin-session">
            <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-[9px] border bg-secondary text-muted-foreground">
              <MonitorSmartphoneIcon className="size-4" />
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-sm font-medium">{describeAgent(session.userAgent) ?? "–"}</span>
              <span className="text-xs text-muted-foreground">{m.admin_session_meta({ date: formatDate(session.createdAt), last: lastSeen(session.lastSeenAt) })}</span>
            </div>
            {!locked && (
              <Button variant="outline" className="h-9 rounded-[8px] bg-transparent px-3 text-[13px]" onClick={() => void onEnd(session.id)}>
                {m.admin_end()}
              </Button>
            )}
          </div>
        ))}
      </div>
    </Section>
  )
}

function Usage({ data }: { data: AdminUserDetail }) {
  const run = streak(data.usage.activeDates, today())
  const gems = GEM_THRESHOLDS.map((_, i) => (5 - i) as GemTier).map((tier) => ({ tier, count: data.usage.bestScores.filter((score) => gemTier(score) === tier).length }))
  const number = new Intl.NumberFormat(getLocale())
  const figures = [
    { value: number.format(data.usage.cardsLearned), label: m.admin_usage_cards() },
    { value: number.format(data.usage.sessions), label: m.admin_usage_sessions() },
    { value: m.dashboard_days({ count: run.current }), label: m.admin_usage_streak() },
  ]
  return (
    <Section title={m.admin_usage()} testId="admin-usage">
      <dl className="grid grid-cols-3 gap-2 px-5 pt-1">
        {figures.map((f) => (
          <div key={f.label} className="flex flex-col gap-0.5">
            <dd className="text-[20px] font-semibold tracking-[-0.03em]">{f.value}</dd>
            <dt className="order-last text-xs text-muted-foreground">{f.label}</dt>
          </div>
        ))}
      </dl>
      <ul className="flex flex-wrap gap-3 px-5 pt-3" aria-label={m.gem_shelf()}>
        {gems.map((g) => (
          <li key={g.tier} className="flex items-center gap-1.5 font-mono text-[13px]" title={gemName(g.tier)}>
            <Gem tier={g.count ? g.tier : 0} size={22} label={`${gemName(g.tier)}: ${g.count}`} />
            {g.count}
          </li>
        ))}
      </ul>
      <p className="px-5 pt-2 pb-4 text-xs text-muted-foreground">{m.admin_usage_note()}</p>
    </Section>
  )
}

function AuditLog({ data }: { data: AdminUserDetail }) {
  return (
    <Section
      title={m.admin_log()}
      testId="admin-log"
      action={
        data.audit.length > 0 && (
          <Link to="/admin/log" search={{ q: data.username ?? data.email }} className="text-[13px] text-brand-text hover:underline">
            {m.admin_log_all()}
          </Link>
        )
      }
    >
      <ul className="flex flex-col pb-2">
        {data.audit.map((entry) => {
          const detail = logDetail(entry)
          return (
            <li key={entry.id} className="flex flex-col px-5 py-2" data-action={entry.action}>
              <span className="text-sm font-medium">{logAction(entry).label}</span>
              {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
              <span className="text-xs text-muted-foreground">{m.admin_log_by({ name: entry.actor ? `@${entry.actor}` : "–", date: formatDateTime(entry.createdAt) })}</span>
            </li>
          )
        })}
        <li className="flex flex-col px-5 py-2">
          <span className="text-sm font-medium">{m.admin_account_created()}</span>
          <span className="text-xs text-muted-foreground">{formatDateTime(data.createdAt)}</span>
        </li>
      </ul>
    </Section>
  )
}

function Role({ data, locked, onChange }: { data: AdminUserDetail; locked: boolean; onChange: (role: "user" | "admin") => Promise<boolean> }) {
  const role = data.fixedAdmin ? "admin" : data.role
  const disabled = locked || data.fixedAdmin
  return (
    <div className="flex flex-col gap-1.5" data-testid="admin-role">
      <div className="flex items-center justify-between gap-3">
        <span className="text-sm" id="admin-role-label">
          {m.admin_role()}
        </span>
        <div role="radiogroup" aria-labelledby="admin-role-label" className="flex gap-0.5 rounded-[10px] bg-secondary p-[3px] text-[13px]">
          {(["user", "admin"] as const).map((id) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={role === id}
              disabled={disabled}
              onClick={() => role !== id && void onChange(id)}
              className={cn("h-9 cursor-pointer rounded-lg px-4 disabled:cursor-not-allowed", role === id ? "bg-card text-foreground shadow-card" : "text-muted-foreground")}
            >
              {id === "admin" ? m.admin_role_admin() : m.admin_role_user()}
            </button>
          ))}
        </div>
      </div>
      {data.fixedAdmin && <span className="text-xs text-muted-foreground">{m.admin_role_fixed()}</span>}
    </div>
  )
}

const BAN_DAYS = [1, 7, 30, null] as const

function BanDialog({ name, disabled, onBan }: { name: string; disabled: boolean; onBan: (body: { reason?: string; days?: number | null }) => Promise<boolean> }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("")
  const [days, setDays] = useState<number | null>(7)
  return (
    <>
      <Button variant="outline" className="h-10 rounded-[10px] border-destructive-line bg-transparent text-destructive hover:text-destructive" disabled={disabled} onClick={() => setOpen(true)}>
        <BanIcon aria-hidden="true" />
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
                  className={cn("h-10 cursor-pointer rounded-[9px] border px-3 text-[13px]", days === value ? "border-brand-line bg-brand-soft text-brand-text" : "bg-card")}
                >
                  {value === null ? m.admin_ban_forever() : m.admin_ban_days({ count: value })}
                </button>
              ))}
            </div>
            {days !== null && <span className="text-xs text-muted-foreground">{m.admin_ban_ends({ date: formatDateTime(Date.now() + days * 86_400_000) })}</span>}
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

function DeleteDialog({ name, email, disabled, onDelete, onDeleted }: { name: string; email: string; disabled: boolean; onDelete: (email: string) => Promise<boolean>; onDeleted: () => void }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState("")
  return (
    <>
      <Button variant="outline" className="h-10 self-start rounded-[10px] border-destructive-line bg-transparent px-4 text-destructive hover:text-destructive" disabled={disabled} onClick={() => setOpen(true)}>
        <Trash2Icon aria-hidden="true" />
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
                const done = await onDelete(typed)
                setOpen(false)
                if (done) onDeleted()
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
              await navigate({ to: "/login", search: { redirect: `/admin/users?user=${encodeURIComponent(userId)}` } })
            }}
          >
            {m.reauth_button()}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
