import { useDeferredValue, useState } from "react"
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { ChevronLeftIcon, ChevronRightIcon, SearchIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AdminHeading, AdminProblem, Chip, formatDateTime, logAction, logDetail } from "@/components/admin/common"
import { adminLogQuery, LOG_GROUPS, type LogEntry, type LogGroup } from "@/lib/admin"
import type { ApiError } from "@/lib/api"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { ScrollArea } from "@/components/ui/scroll-area"

// The admin log of the whole instance: every admin action with time, admin and the account it
// was about. Entries cannot be changed or removed.
interface LogSearch {
  group?: LogGroup
  q?: string
}

export const Route = createFileRoute("/_app/admin/log")({
  staticData: { title: m.admin_nav_log },
  validateSearch: (search: Record<string, unknown>): LogSearch => ({
    group: LOG_GROUPS.includes(search.group as LogGroup) ? (search.group as LogGroup) : undefined,
    q: typeof search.q === "string" && search.q ? search.q.slice(0, 100) : undefined,
  }),
  component: LogPage,
})

const GROUP_LABEL: Record<LogGroup | "all", () => string> = {
  all: m.admin_log_group_all,
  bans: m.admin_log_group_bans,
  roles: m.admin_log_group_roles,
  deletions: m.admin_log_group_deletions,
  sessions: m.admin_log_group_sessions,
  instance: m.admin_log_group_instance,
}

function LogPage() {
  const search = Route.useSearch()
  const navigate = useNavigate({ from: Route.fullPath })
  const [query, setQuery] = useState(search.q ?? "")
  const deferred = useDeferredValue(query)
  const [page, setPage] = useState(1)
  const group = search.group ?? null
  const log = useQuery(adminLogQuery({ group, q: deferred, page }))
  if (log.error) return <AdminProblem error={log.error as unknown as ApiError} />
  const data = log.data
  const from = data && data.total ? (data.page - 1) * data.pageSize + 1 : 0
  const to = data ? Math.min(data.total, data.page * data.pageSize) : 0

  return (
    <div className="flex flex-col gap-5">
      <AdminHeading title={m.admin_nav_log()} lead={m.admin_log_lead()} />
      <section className="flex flex-col overflow-hidden rounded-2xl border bg-card shadow-card" data-testid="admin-log-page">
        <div className="flex flex-col gap-3 px-4 pt-4 pb-3.5 md:flex-row md:flex-wrap md:items-center md:justify-between md:px-5">
          <div role="tablist" aria-label={m.admin_filter()} className="-mx-1 flex gap-0.5 overflow-x-auto rounded-[10px] bg-secondary p-[3px] text-[13px] md:mx-0">
            {(["all", ...LOG_GROUPS] as const).map((id) => {
              const current = (group ?? "all") === id
              return (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={current}
                  onClick={() => {
                    setPage(1)
                    void navigate({ search: (prev) => ({ ...prev, group: id === "all" ? undefined : id }), replace: true })
                  }}
                  className={cn("h-9 flex-none cursor-pointer rounded-lg px-3 whitespace-nowrap", current ? "bg-card text-foreground shadow-card" : "text-muted-foreground")}
                >
                  {GROUP_LABEL[id]()}
                </button>
              )
            })}
          </div>
          <label className="relative flex w-full items-center md:max-w-72">
            <SearchIcon aria-hidden="true" className="pointer-events-none absolute left-3 size-4 text-muted-foreground" />
            <Input
              type="search"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setPage(1)
              }}
              placeholder={m.admin_log_search()}
              aria-label={m.admin_log_search()}
              className="h-10 rounded-[10px] pl-9"
            />
          </label>
        </div>

        <ScrollArea orientation="horizontal" className="hidden md:block">
          <table className="w-full min-w-[760px] border-separate border-spacing-0 text-sm">
            <thead>
              <tr className="text-left text-xs text-muted-foreground">
                <th scope="col" className="border-y px-5 py-2.5 font-medium">{m.admin_log_col_time()}</th>
                <th scope="col" className="border-y px-3 py-2.5 font-medium">{m.admin_log_col_action()}</th>
                <th scope="col" className="border-y px-3 py-2.5 font-medium">{m.admin_log_col_admin()}</th>
                <th scope="col" className="border-y px-3 py-2.5 font-medium">{m.admin_log_col_target()}</th>
                <th scope="col" className="border-y px-5 py-2.5 font-medium">{m.admin_log_col_detail()}</th>
              </tr>
            </thead>
            <tbody>
              {data?.entries.map((entry) => {
                const action = logAction(entry)
                return (
                  <tr key={entry.id} className="[&:not(:last-child)>*]:border-b" data-action={entry.action} data-testid="admin-log-entry">
                    <td className="px-5 py-2.5 font-mono text-xs whitespace-nowrap text-muted-foreground">{formatDateTime(entry.createdAt)}</td>
                    <td className="px-3 py-2.5">
                      <Chip tone={action.tone}>{action.label}</Chip>
                    </td>
                    <td className="px-3 py-2.5">
                      <Person person={entry.actor} />
                    </td>
                    <td className="px-3 py-2.5">
                      <Target entry={entry} />
                    </td>
                    <td className="px-5 py-2.5 text-[13px] text-muted-foreground">{logDetail(entry) || "–"}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </ScrollArea>
        <ul className="flex flex-col border-t md:hidden">
          {data?.entries.map((entry) => {
            const action = logAction(entry)
            const detail = logDetail(entry)
            return (
              <li key={entry.id} className="flex flex-col gap-1 px-4 py-3 [&:not(:last-child)]:border-b" data-action={entry.action}>
                <span className="flex flex-wrap items-center gap-2 text-sm">
                  <Chip tone={action.tone}>{action.label}</Chip>
                  <Target entry={entry} />
                </span>
                {detail && <span className="text-xs text-muted-foreground">{detail}</span>}
                <span className="font-mono text-[11.5px] text-muted-foreground">
                  {formatDateTime(entry.createdAt)} · {entry.actor.name ?? "–"}
                </span>
              </li>
            )
          })}
        </ul>
        {data && !data.entries.length && <p className="border-t px-5 py-6 text-center text-[13px] text-muted-foreground">{m.admin_log_none()}</p>}
        {data && data.total > data.pageSize && (
          <div className="flex items-center justify-between gap-3 border-t px-5 py-3 text-[13px] text-muted-foreground">
            <span>{m.admin_page({ from, to, total: data.total })}</span>
            <div className="flex gap-1.5">
              <Button variant="outline" size="icon" className="size-10 bg-transparent" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label={m.admin_prev()}>
                <ChevronLeftIcon aria-hidden="true" />
              </Button>
              <Button variant="outline" size="icon" className="size-10 bg-transparent" disabled={to >= data.total} onClick={() => setPage(page + 1)} aria-label={m.admin_next()}>
                <ChevronRightIcon aria-hidden="true" />
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  )
}

function Person({ person }: { person: { id: string; name: string | null } }) {
  if (!person.name) return <span className="text-muted-foreground">{m.admin_log_deleted_account()}</span>
  return (
    <Link to="/admin/users" search={{ user: person.id }} className="text-brand-text hover:underline">
      {person.name}
    </Link>
  )
}

function Target({ entry }: { entry: LogEntry }) {
  if (!entry.target) return <span className="text-muted-foreground">{m.admin_log_instance()}</span>
  if (entry.action === "delete_user") return <span className="text-muted-foreground">{entry.target.name ?? m.admin_log_deleted_account()}</span>
  return <Person person={entry.target} />
}
