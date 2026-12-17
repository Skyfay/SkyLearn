import { useDeferredValue, useState } from "react"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ChevronLeftIcon, ChevronRightIcon, DownloadIcon, SearchIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AdminHeading, Avatar, Chip, formatDate, lastSeen, userStatus } from "@/components/admin/common"
import { UserPanel } from "@/components/admin/user-panel"
import { adminUsersQuery, USER_FILTERS, USERS_CSV_URL, type AdminUserRow, type UserFilter } from "@/lib/admin"
import { oidcProviderName } from "@/lib/oidc"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { ScrollArea } from "@/components/ui/scroll-area"

// The user list (design canvas "Admin 2"): filters, search and pages; a click on a row opens the
// account in a side panel next to the list, or in its place on narrow screens. The open account,
// the filter and the page live in the URL (?user=, ?filter=, ?page=), so links can point at them.
interface UsersSearch {
  user?: string
  filter?: UserFilter
  page?: number
}

export const Route = createFileRoute("/_app/admin/users")({
  staticData: { title: m.admin_nav_users },
  validateSearch: (search: Record<string, unknown>): UsersSearch => ({
    user: typeof search.user === "string" && search.user.length <= 100 ? search.user : undefined,
    filter: USER_FILTERS.includes(search.filter as UserFilter) && search.filter !== "all" ? (search.filter as UserFilter) : undefined,
    page: typeof search.page === "number" && search.page > 1 ? Math.floor(search.page) : undefined,
  }),
  component: UsersPage,
})

const FILTER_LABEL: Record<UserFilter, (count: number) => string> = {
  all: (count) => m.admin_filter_all({ count }),
  no2fa: (count) => m.admin_filter_no2fa({ count }),
  banned: (count) => m.admin_filter_banned({ count }),
  admin: (count) => m.admin_filter_admin({ count }),
  inactive: (count) => m.admin_filter_inactive({ count }),
  setup: (count) => m.admin_filter_setup({ count }),
}

function UsersPage() {
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [query, setQuery] = useState("")
  const deferred = useDeferredValue(query)
  const filter = search.filter ?? "all"
  const page = search.page ?? 1
  const list = useQuery(adminUsersQuery({ q: deferred, filter, page }))
  const data = list.data
  const selected = search.user
  const from = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0
  const to = data ? Math.min(data.total, data.page * data.pageSize) : 0
  const go = (next: UsersSearch) => void navigate({ search: (prev) => ({ ...prev, ...next }), replace: true })

  return (
    <div className="flex flex-col gap-5">
      <div className={cn(selected && "hidden xl:block")}>
        <AdminHeading
          title={m.admin_users()}
          lead={data ? m.admin_users_lead({ count: data.counts.all }) : undefined}
          actions={
            <Button variant="outline" nativeButton={false} render={<a href={USERS_CSV_URL} download />} className="h-10 rounded-[10px] bg-transparent px-3.5">
              <DownloadIcon aria-hidden="true" />
              {m.admin_csv()}
            </Button>
          }
        />
      </div>
      <div className={cn("grid items-start gap-4", selected && "xl:grid-cols-[minmax(0,1fr)_380px]")}>
        <section className={cn("flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card shadow-card", selected && "hidden xl:flex")} data-testid="admin-users">
          <div className="flex flex-col gap-3 px-4 pt-4 pb-3.5 md:px-5">
            <div role="tablist" aria-label={m.admin_filter()} className="-mx-1 flex gap-0.5 overflow-x-auto rounded-[10px] bg-secondary p-[3px] text-[13px] md:mx-0 md:flex-wrap md:self-start">
              {USER_FILTERS.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={filter === id}
                  onClick={() => go({ filter: id === "all" ? undefined : id, page: undefined })}
                  className={cn("h-9 flex-none cursor-pointer rounded-lg px-3 whitespace-nowrap", filter === id ? "bg-card text-foreground shadow-card" : "text-muted-foreground")}
                >
                  {FILTER_LABEL[id](data?.counts[id] ?? 0)}
                </button>
              ))}
            </div>
            <label className="relative flex w-full items-center md:max-w-80">
              <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value)
                  if (page > 1) go({ page: undefined })
                }}
                placeholder={m.admin_search()}
                aria-label={m.admin_search()}
                className="h-10 rounded-[10px] pl-9"
              />
            </label>
          </div>

          <UserTable users={data?.users} selected={selected} compact={!!selected} linkTo={(id) => ({ ...search, user: id })} onOpen={(id) => go({ user: id })} />
          <ul className="flex flex-col border-t md:hidden">
            {data?.users.map((user) => (
              <li key={user.id} className="[&:not(:last-child)]:border-b">
                <Link to="/admin/users" search={{ ...search, user: user.id }} className="flex min-h-[60px] items-center gap-3 px-4 py-2.5" data-testid={`admin-user-card-${user.username ?? user.id}`}>
                  <Avatar name={user.username ?? user.email} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate text-sm font-medium">{user.username ?? user.email}</span>
                    <span className="truncate text-xs text-muted-foreground">{user.email}</span>
                  </span>
                  <StatusChips user={user} />
                  <ChevronRightIcon aria-hidden="true" className="size-4 flex-none text-muted-foreground" />
                </Link>
              </li>
            ))}
          </ul>
          {data && !data.users.length && <p className="px-5 py-6 text-center text-[13px] text-muted-foreground">{m.admin_no_users()}</p>}

          {data && data.total > 0 && (
            <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-[13px] text-muted-foreground">
              <span data-testid="admin-users-range">{m.admin_page({ from, to, total: data.total })}</span>
              <div className="flex gap-1.5">
                <Button variant="outline" size="icon" className="size-10 bg-transparent" disabled={page <= 1} onClick={() => go({ page: page - 1 > 1 ? page - 1 : undefined })} aria-label={m.admin_prev()}>
                  <ChevronLeftIcon aria-hidden="true" />
                </Button>
                <Button variant="outline" size="icon" className="size-10 bg-transparent" disabled={to >= data.total} onClick={() => go({ page: page + 1 })} aria-label={m.admin_next()}>
                  <ChevronRightIcon aria-hidden="true" />
                </Button>
              </div>
            </div>
          )}
        </section>

        {selected && (
          <div className="flex min-w-0 flex-col gap-3 xl:sticky xl:top-4">
            <UserPanel key={selected} userId={selected} onClose={() => go({ user: undefined })} />
          </div>
        )}
      </div>
    </div>
  )
}

/** Badges a phone row shows: status unless active, and a missing second factor. */
function StatusChips({ user }: { user: AdminUserRow }) {
  const status = userStatus(user)
  const unprotected = user.methods.password && !user.twoFactor
  return (
    <span className="flex flex-none gap-1">
      {status.id !== "active" && <Chip tone={status.tone}>{status.label}</Chip>}
      {unprotected && <Chip tone="bad">⚠ {m.admin_col_2fa()}</Chip>}
    </span>
  )
}

function secondFactor(user: AdminUserRow): string | null {
  if (user.methods.passkeys) return m.admin_method_passkey()
  if (user.twoFactor) return m.admin_2fa_app()
  if (user.methods.providers.length && !user.methods.password) return m.admin_2fa_provider({ provider: oidcProviderName(user.methods.providers[0]) })
  return null
}

const th = "border-b px-3 py-2.5 text-left font-medium first:pl-5 last:pr-5"

function UserTable({
  users,
  selected,
  compact,
  linkTo,
  onOpen,
}: {
  users: AdminUserRow[] | undefined
  selected: string | undefined
  compact: boolean
  linkTo: (id: string) => UsersSearch
  onOpen: (id: string) => void
}) {
  return (
    <ScrollArea orientation="horizontal" className="hidden md:block">
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr className="text-xs text-muted-foreground">
            <th scope="col" className={cn(th, "border-t")}>{m.admin_col_user()}</th>
            {!compact && <th scope="col" className={cn(th, "border-t")}>{m.admin_col_signin()}</th>}
            <th scope="col" className={cn(th, "border-t")}>{m.admin_col_2fa()}</th>
            <th scope="col" className={cn(th, "border-t")}>{m.admin_col_last_login()}</th>
            {!compact && <th scope="col" className={cn(th, "border-t")}>{m.admin_col_registered()}</th>}
            <th scope="col" className={cn(th, "border-t")}>{m.admin_col_status()}</th>
          </tr>
        </thead>
        <tbody>
          {users?.map((user) => {
            const status = userStatus(user)
            const factor = secondFactor(user)
            const active = user.id === selected
            return (
              <tr
                key={user.id}
                onClick={() => onOpen(user.id)}
                className={cn("cursor-pointer [&:not(:last-child)>*]:border-b", active ? "bg-brand-soft" : "hover:bg-secondary/60")}
                data-testid={`admin-user-${user.username ?? user.id}`}
              >
                <th scope="row" className="px-3 py-2.5 pl-5 text-left font-medium">
                  <Link
                    to="/admin/users"
                    search={linkTo(user.id)}
                    aria-current={active ? "true" : undefined}
                    onClick={(event) => event.stopPropagation()}
                    className="flex items-center gap-3 rounded-md hover:underline"
                  >
                    <Avatar name={user.username ?? user.email} size="sm" />
                    <span className="flex min-w-0 flex-col">
                      <span className="flex items-center gap-1.5 truncate">
                        {user.username ?? user.email}
                        {user.admin && <Chip tone="brand">{m.admin_role_admin()}</Chip>}
                      </span>
                      <span className="truncate text-xs font-normal text-muted-foreground">{user.email}</span>
                    </span>
                  </Link>
                </th>
                {!compact && (
                  <td className="px-3 py-2.5">
                    <span className="flex flex-wrap gap-1">
                      {user.methods.providers.map((id) => (
                        <Chip key={id}>{oidcProviderName(id)}</Chip>
                      ))}
                      {user.methods.passkeys > 0 && <Chip>{m.admin_method_passkey()}</Chip>}
                      {user.methods.password && <Chip>{m.admin_method_password()}</Chip>}
                    </span>
                  </td>
                )}
                <td className="px-3 py-2.5 text-[13px]">{factor ?? (user.setupDone ? <Chip tone="bad">⚠ {m.admin_2fa_none()}</Chip> : "–")}</td>
                <td className="px-3 py-2.5 text-[13px] whitespace-nowrap text-muted-foreground">{lastSeen(user.lastLoginAt)}</td>
                {!compact && <td className="px-3 py-2.5 font-mono text-xs text-muted-foreground">{formatDate(user.createdAt)}</td>}
                <td className="px-3 py-2.5 pr-5">
                  <Chip tone={status.tone} status={status.id}>
                    {status.label}
                  </Chip>
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </ScrollArea>
  )
}
