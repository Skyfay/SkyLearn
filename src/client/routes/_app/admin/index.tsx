import { useDeferredValue, useState } from "react"
import { createFileRoute, Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ChevronLeftIcon, ChevronRightIcon, SearchIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { exerciseTitle } from "@/components/learn/labels"
import { adminOverviewQuery, adminUsersQuery, type AdminUserRow, type UserFilter } from "@/lib/admin"
import type { ApiError } from "@/lib/api"
import { LegalEditor } from "@/components/admin/legal-editor"
import { AdminProblem, formatDate, lastSeen, userStatus } from "@/components/admin/common"
import { contentIndexQuery, localized } from "@/lib/content"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { oidcProviderName } from "@/lib/oidc"

// Admin overview of the design canvas ("Admin · Übersicht & Nutzer"): figures of the instance,
// active users per day, the content packs this build ships, and the user list with search and
// filters. Admins see sign-in data and totals only, never answers.
export const Route = createFileRoute("/_app/admin/")({
  component: AdminPage,
})

function AdminPage() {
  const overview = useQuery(adminOverviewQuery)
  if (overview.error) return <AdminProblem error={overview.error as unknown as ApiError} />
  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-[28px] font-semibold tracking-[-0.03em]">{m.admin_title()}</h1>
        <p className="text-sm text-muted-foreground">{m.admin_lead()}</p>
      </div>
      <Figures />
      <div className="grid items-start gap-4 lg:grid-cols-[1.1fr_1fr]">
        <ActiveChart />
        <ContentPacks />
      </div>
      <UserTable />
      <LegalEditor />
    </div>
  )
}

function Figures() {
  const { data } = useQuery(adminOverviewQuery)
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
        <div key={tile.id} className="flex flex-col gap-1 rounded-[14px] border bg-card px-4 py-3.5 shadow-card">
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

function ActiveChart() {
  const { data } = useQuery(adminOverviewQuery)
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
      <div className="flex h-36 items-end gap-1" role="img" aria-label={m.admin_chart()}>
        {days.map((d) => (
          <span
            key={d.date}
            title={m.admin_chart_day({ date: at(d.date), count: d.users })}
            className={cn("min-h-[3px] flex-1 rounded-[4px]", d.users ? "bg-primary" : "bg-secondary")}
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

function ContentPacks() {
  const index = useQuery(contentIndexQuery)
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card">
      <div className="flex items-baseline justify-between gap-3 px-5 pt-5 pb-3">
        <h2 className="text-[15px] font-semibold">{m.admin_content()}</h2>
        {index.data && <span className="font-mono text-xs text-muted-foreground">{m.admin_content_version({ version: index.data.version })}</span>}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="border-y px-5 py-2.5 font-medium">{m.admin_col_pack()}</th>
              <th scope="col" className="border-y px-3 py-2.5 font-medium">{m.admin_col_dataset()}</th>
              <th scope="col" className="border-y px-3 py-2.5 text-right font-medium">{m.admin_col_items()}</th>
              <th scope="col" className="border-y px-5 py-2.5 font-medium">{m.admin_col_exercises()}</th>
            </tr>
          </thead>
          <tbody>
            {index.data?.packs.map((pack) => (
              <tr key={pack.id} className="[&:not(:last-child)>*]:border-b">
                <th scope="row" className="px-5 py-2.5 text-left font-medium">
                  {localized(pack.title)}
                  <div className="font-mono text-[11px] font-normal text-muted-foreground">{pack.id}</div>
                </th>
                <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">
                  {pack.dataset} v{index.data.datasets[pack.dataset]?.version}
                </td>
                <td className="px-3 py-2.5 text-right font-mono text-xs">{pack.itemCount}</td>
                <td className="px-5 py-2.5 text-xs text-muted-foreground">{pack.exercises.map((e) => exerciseTitle(e.id)).join(", ")}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

const FILTERS: { id: UserFilter; label: (count: number) => string }[] = [
  { id: "all", label: (count) => m.admin_filter_all({ count }) },
  { id: "no2fa", label: (count) => m.admin_filter_no2fa({ count }) },
  { id: "banned", label: (count) => m.admin_filter_banned({ count }) },
  { id: "admin", label: (count) => m.admin_filter_admin({ count }) },
]

function UserTable() {
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<UserFilter>("all")
  const [page, setPage] = useState(1)
  const deferred = useDeferredValue(query)
  const list = useQuery(adminUsersQuery({ q: deferred, filter, page }))
  const data = list.data
  const from = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0
  const to = data ? Math.min(data.total, data.page * data.pageSize) : 0
  return (
    <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card" data-testid="admin-users">
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-3.5">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-[15px] font-semibold">{m.admin_users()}</h2>
          <div role="tablist" aria-label={m.pack_filter()} className="flex gap-0.5 rounded-[10px] bg-secondary p-[3px] text-[13px]">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => {
                  setFilter(f.id)
                  setPage(1)
                }}
                className={cn("h-[30px] cursor-pointer rounded-lg px-3", filter === f.id ? "bg-card text-foreground shadow-card" : "text-muted-foreground")}
              >
                {f.label(data?.counts[f.id] ?? 0)}
              </button>
            ))}
          </div>
        </div>
        <label className="relative flex w-full items-center sm:w-72">
          <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
          <Input
            type="search"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setPage(1)
            }}
            placeholder={m.admin_search()}
            aria-label={m.admin_search()}
            className="h-9 rounded-[9px] pl-9"
          />
        </label>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[860px] border-separate border-spacing-0 text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th scope="col" className="border-y px-5 py-2.5 font-medium">{m.admin_col_user()}</th>
              <th scope="col" className="border-y px-3 py-2.5 font-medium">{m.admin_col_signin()}</th>
              <th scope="col" className="border-y px-3 py-2.5 font-medium">{m.admin_col_2fa()}</th>
              <th scope="col" className="border-y px-3 py-2.5 font-medium">{m.admin_col_last_login()}</th>
              <th scope="col" className="border-y px-3 py-2.5 font-medium">{m.admin_col_registered()}</th>
              <th scope="col" className="border-y px-5 py-2.5 font-medium">{m.admin_col_status()}</th>
            </tr>
          </thead>
          <tbody>
            {data?.users.map((user) => <UserRow key={user.id} user={user} />)}
            {data && !data.users.length && (
              <tr>
                <td colSpan={6} className="px-5 py-6 text-center text-[13px] text-muted-foreground">
                  {m.admin_no_users()}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {data && data.total > 0 && (
        <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-[13px] text-muted-foreground">
          <span data-testid="admin-users-range">{m.admin_page({ from, to, total: data.total })}</span>
          <div className="flex gap-1.5">
            <Button variant="outline" size="icon" className="size-9 bg-transparent" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label={m.admin_prev()}>
              <ChevronLeftIcon aria-hidden="true" />
            </Button>
            <Button variant="outline" size="icon" className="size-9 bg-transparent" disabled={to >= data.total} onClick={() => setPage(page + 1)} aria-label={m.admin_next()}>
              <ChevronRightIcon aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </section>
  )
}

const chip = "inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium"

function UserRow({ user }: { user: AdminUserRow }) {
  const status = userStatus(user)
  const name = user.username ?? user.email
  const secondFactor = user.methods.passkeys ? m.admin_method_passkey() : user.twoFactor ? m.admin_2fa_app() : user.methods.providers.length && !user.methods.password ? m.admin_2fa_provider({ provider: oidcProviderName(user.methods.providers[0]) }) : null
  return (
    <tr className="[&:not(:last-child)>*]:border-b" data-testid={`admin-user-${user.username ?? user.id}`}>
      <th scope="row" className="px-5 py-2.5 text-left font-medium">
        <Link to="/admin/users/$userId" params={{ userId: user.id }} className="flex items-center gap-3 hover:underline">
          <span aria-hidden="true" className="inline-flex size-8 flex-none items-center justify-center rounded-full border border-brand-line bg-brand-soft text-xs font-semibold text-brand-text uppercase">
            {name.slice(0, 2)}
          </span>
          <span className="flex min-w-0 flex-col">
            <span className="flex items-center gap-1.5 truncate">
              {user.username ? `@${user.username}` : user.email}
              {user.admin && <span className={cn(chip, "border-brand-line bg-brand-soft text-brand-text")}>{m.admin_role_admin()}</span>}
            </span>
            <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
          </span>
        </Link>
      </th>
      <td className="px-3 py-2.5">
        <span className="flex flex-wrap gap-1">
          {user.methods.providers.map((id) => (
            <span key={id} className={cn(chip, "bg-secondary")}>
              {oidcProviderName(id)}
            </span>
          ))}
          {user.methods.passkeys > 0 && <span className={cn(chip, "bg-secondary")}>{m.admin_method_passkey()}</span>}
          {user.methods.password && <span className={cn(chip, "bg-secondary")}>{m.admin_method_password()}</span>}
        </span>
      </td>
      <td className="px-3 py-2.5 text-[13px]">
        {secondFactor ?? <span className={cn(chip, "border-destructive-line bg-destructive-soft text-destructive")}>⚠ {m.admin_2fa_none()}</span>}
      </td>
      <td className="px-3 py-2.5 text-[13px] text-muted-foreground">{lastSeen(user.lastLoginAt)}</td>
      <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">{formatDate(user.createdAt)}</td>
      <td className="px-5 py-2.5">
        <span className={cn(chip, status.className)} data-status={status.id}>
          {status.label}
        </span>
      </td>
    </tr>
  )
}
