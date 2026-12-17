import type { ReactNode } from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { BanIcon, ChevronRightIcon, FileTextIcon, ShieldAlertIcon, TriangleAlertIcon } from "lucide-react"
import { ALL_LOCALES, LEGAL_KINDS, type LegalKind } from "@shared/legal"
import { AdminHeading, AdminProblem, Card, Chip, formatDate, formatDateTime, logAction, logDetail } from "@/components/admin/common"
import { statusItems } from "@/components/admin/instance-status"
import { LANGUAGE_NAMES } from "@/components/layout/language-switch"
import { adminInstanceQuery, adminLogQuery, adminOverviewQuery, type InstanceOverview, type InstanceStatus } from "@/lib/admin"
import type { ApiError } from "@/lib/api"
import { instance } from "@/lib/instance"
import { adminLegalQuery } from "@/lib/legal"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale, locales } from "@/paraglide/runtime.js"

// Admin overview (design canvas "Admin 1"): the instance's setup at a glance, its figures, what needs
// attention and the latest admin actions. Admins see sign-in data and totals, never answers.
export const Route = createFileRoute("/_app/admin/")({
  staticData: { title: m.admin_nav_overview },
  component: AdminOverview,
})

function AdminOverview() {
  const overview = useQuery(adminOverviewQuery)
  const status = useQuery(adminInstanceQuery)
  if (overview.error) return <AdminProblem error={overview.error as unknown as ApiError} />
  return (
    <div className="flex flex-col gap-5">
      <AdminHeading title={m.admin_title()} lead={m.admin_lead()} />
      <StatusCards status={status.data} />
      <Figures data={overview.data} />
      <div className="grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
        <div className="flex flex-col gap-4">
          <ActiveChart data={overview.data} />
          <Attention overview={overview.data} status={status.data} />
        </div>
        <RecentActions />
      </div>
    </div>
  )
}

function StatusCards({ status }: { status: InstanceStatus | undefined }) {
  if (!status) return <div className="h-[118px] rounded-2xl border bg-card shadow-card" aria-hidden="true" />
  return (
    <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5" aria-label={m.admin_instance_status()}>
      {statusItems(status).map((item) => (
        <li key={item.id}>
          <Link
            to="/admin/instance"
            className="flex h-full flex-col gap-2 rounded-2xl border bg-card px-4 py-3.5 shadow-card hover:border-border-strong"
            data-testid={`admin-status-${item.id}`}
          >
            <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <item.icon aria-hidden="true" className="size-3.5" />
              {item.label}
            </span>
            <Chip tone={item.tone} className="self-start">
              {item.value}
            </Chip>
            <span className="text-xs leading-[1.4] break-words text-muted-foreground">{item.detail}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function Figures({ data }: { data: InstanceOverview | undefined }) {
  const tiles = [
    { id: "users", label: m.admin_kpi_users(), value: data?.users, note: data ? m.admin_kpi_new({ count: data.newThisWeek }) : "" },
    { id: "active", label: m.admin_kpi_active(), value: data?.active, note: data ? m.admin_kpi_active_share({ percent: data.users ? Math.round((data.active / data.users) * 100) : 0 }) : "" },
    {
      id: "protected",
      label: m.admin_kpi_protected(),
      value: data ? `${data.users ? Math.round(((data.users - data.withoutProtection) / data.users) * 100) : 100} %` : undefined,
      note: data ? m.admin_kpi_unprotected({ count: data.withoutProtection }) : "",
    },
    { id: "banned", label: m.admin_kpi_banned(), value: data?.banned, note: "" },
  ]
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((tile) => (
        <div key={tile.id} className="flex flex-col gap-1 rounded-2xl border bg-card px-4 py-3.5 shadow-card">
          <dt className="text-xs text-muted-foreground">{tile.label}</dt>
          <dd className="text-[28px] font-semibold tracking-[-0.03em]" data-testid={`admin-kpi-${tile.id}`}>
            {tile.value ?? "–"}
          </dd>
          {tile.note && <span className="text-xs text-muted-foreground">{tile.note}</span>}
        </div>
      ))}
    </dl>
  )
}

function ActiveChart({ data }: { data: InstanceOverview | undefined }) {
  const days = data?.activePerDay ?? []
  const max = Math.max(1, ...days.map((d) => d.users))
  const label = new Intl.DateTimeFormat(getLocale(), { day: "numeric", month: "short" })
  const at = (date: string) => label.format(new Date(`${date}T12:00:00`))
  return (
    <section className="flex flex-col gap-3 rounded-2xl border bg-card p-5 shadow-card">
      <div className="flex items-baseline justify-between">
        <h2 className="text-[15px] font-semibold">{m.admin_chart()}</h2>
        <span className="text-xs text-muted-foreground">{m.admin_chart_range()}</span>
      </div>
      <div className="flex h-24 items-end gap-1" role="img" aria-label={m.admin_chart()}>
        {days.map((d, i) => (
          <span
            key={d.date}
            title={m.admin_chart_day({ date: at(d.date), count: d.users })}
            className={cn("min-h-[3px] flex-1 rounded-[4px]", !d.users ? "bg-secondary" : i === days.length - 1 ? "bg-primary" : "bg-brand-line")}
            style={{ height: `${(d.users / max) * 100}%` }}
          />
        ))}
      </div>
      {days.length > 0 && (
        <div className="flex justify-between font-mono text-[11px] text-muted-foreground">
          <span>{at(days[0].date)}</span>
          <span>{m.admin_chart_today({ count: days.at(-1)!.users })}</span>
        </div>
      )}
    </section>
  )
}

interface Notice {
  id: string
  icon: ReactNode
  tone: "bad" | "warn" | "muted"
  title: string
  text: string
  link: ReactNode
}

const legalTitle: Record<LegalKind, () => string> = { privacy: m.legal_privacy, imprint: m.legal_imprint }
const legalUrl: Record<LegalKind, string | null> = { privacy: instance.privacyUrl, imprint: instance.imprintUrl }

function Attention({ overview, status }: { overview: InstanceOverview | undefined; status: InstanceStatus | undefined }) {
  const legal = useQuery(adminLegalQuery)
  const notices: Notice[] = []
  const linkClass = "inline-flex h-9 flex-none items-center rounded-[9px] border px-3 text-[13px] font-medium hover:bg-secondary"
  if (status?.mail.error) {
    notices.push({ id: "mail", icon: <TriangleAlertIcon />, tone: "bad", title: m.admin_attention_mail(), text: status.mail.error, link: <Link to="/admin/instance" className={linkClass}>{m.admin_attention_open()}</Link> })
  }
  for (const provider of status?.signIn.providers.filter((p) => p.state !== "ok") ?? []) {
    notices.push({
      id: `oidc-${provider.id}`,
      icon: <TriangleAlertIcon />,
      tone: "bad",
      title: m.admin_attention_oidc({ provider: provider.name ?? provider.id }),
      text: provider.state === "secret_missing" ? m.admin_oidc_secret_missing() : m.admin_oidc_invalid(),
      link: <Link to="/admin/instance" className={linkClass}>{m.admin_attention_open()}</Link>,
    })
  }
  if (overview?.withoutProtection) {
    notices.push({
      id: "no2fa",
      icon: <ShieldAlertIcon />,
      tone: "warn",
      title: m.admin_attention_no2fa({ count: overview.withoutProtection }),
      text: m.admin_attention_no2fa_text(),
      link: <Link to="/admin/users" search={{ filter: "no2fa" }} className={linkClass}>{m.admin_attention_show()}</Link>,
    })
  }
  for (const ban of overview?.bans ?? []) {
    notices.push({
      id: `ban-${ban.id}`,
      icon: <BanIcon />,
      tone: "muted",
      title: ban.expiresAt ? m.admin_attention_ban_ends({ name: ban.name, date: formatDate(ban.expiresAt) }) : m.admin_attention_ban_forever({ name: ban.name }),
      text: ban.reason ? m.admin_banned_reason({ reason: ban.reason }) : m.admin_attention_ban_no_reason(),
      link: <Link to="/admin/users" search={{ user: ban.id }} className={linkClass}>{m.admin_attention_open()}</Link>,
    })
  }
  if (legal.data) {
    for (const kind of LEGAL_KINDS) {
      if (legalUrl[kind] || legal.data.links.some((link) => link.kind === kind)) continue
      const have = legal.data.pages.filter((page) => page.kind === kind).map((page) => page.locale)
      // A text for every language ("*") leaves none missing.
      const missing = have.includes(ALL_LOCALES) ? [] : locales.filter((locale) => !have.includes(locale))
      if (!missing.length) continue
      notices.push({
        id: `legal-${kind}`,
        icon: <FileTextIcon />,
        tone: "muted",
        title: have.length ? m.admin_attention_legal_language({ page: legalTitle[kind](), languages: missing.map((l) => LANGUAGE_NAMES[l] ?? l).join(", ") }) : m.admin_attention_legal_missing({ page: legalTitle[kind]() }),
        text: m.admin_attention_legal_text(),
        link: <Link to="/admin/legal" className={linkClass}>{m.admin_attention_write()}</Link>,
      })
    }
  }
  return (
    <Card title={m.admin_attention()} action={notices.length > 0 && <Chip tone="brand">{notices.length}</Chip>} testId="admin-attention">
      {notices.length === 0 && <p className="px-5 py-4 text-[13px] text-muted-foreground">{m.admin_attention_none()}</p>}
      <ul>
        {notices.map((notice) => (
          <li key={notice.id} className="flex items-center gap-3 px-5 py-3 [&:not(:last-child)]:border-b">
            <span
              aria-hidden="true"
              className={cn(
                "inline-flex size-8 flex-none items-center justify-center rounded-[9px] border bg-secondary [&>svg]:size-4",
                notice.tone === "bad" ? "text-destructive" : notice.tone === "warn" ? "text-warning" : "text-muted-foreground",
              )}
            >
              {notice.icon}
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium">{notice.title}</span>
              <span className="text-xs break-words text-muted-foreground">{notice.text}</span>
            </div>
            {notice.link}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function RecentActions() {
  const log = useQuery(adminLogQuery({ group: null, q: "", page: 1 }))
  const entries = log.data?.entries.slice(0, 8) ?? []
  return (
    <Card
      title={m.admin_recent()}
      testId="admin-recent"
      action={
        <Link to="/admin/log" className="inline-flex items-center gap-0.5 text-[13px] text-brand-text hover:underline">
          {m.admin_log_whole()}
          <ChevronRightIcon aria-hidden="true" className="size-3.5" />
        </Link>
      }
    >
      {log.data && entries.length === 0 && <p className="px-5 py-4 text-[13px] text-muted-foreground">{m.admin_log_none()}</p>}
      <ul>
        {entries.map((entry) => {
          const action = logAction(entry)
          const detail = logDetail(entry)
          return (
            <li key={entry.id} className="flex items-start gap-3 px-5 py-3 [&:not(:last-child)]:border-b">
              <span
                aria-hidden="true"
                className={cn("mt-1.5 size-2 flex-none rounded-full", action.tone === "bad" ? "bg-destructive" : action.tone === "ok" ? "bg-success" : action.tone === "brand" ? "bg-primary" : "bg-border-strong")}
              />
              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="text-[13.5px]">
                  <span className="font-semibold">{action.label}</span>
                  {entry.target && <> · {entry.target.name ? `@${entry.target.name}` : m.admin_log_deleted_account()}</>}
                </span>
                <span className="text-xs text-muted-foreground">
                  {[detail, m.admin_log_by_name({ name: entry.actor.name ? `@${entry.actor.name}` : "–" })].filter(Boolean).join(" · ")}
                </span>
              </div>
              <span className="font-mono text-[11.5px] whitespace-nowrap text-muted-foreground">{formatDateTime(entry.createdAt)}</span>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
