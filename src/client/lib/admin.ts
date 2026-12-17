import { keepPreviousData, queryOptions } from "@tanstack/react-query"
import { apiFetch, type ApiError } from "@/lib/api"

// The admin API (/api/admin/*). The server checks the role on every request; the route guard in
// the app only hides the pages.

export type UserFilter = "all" | "no2fa" | "banned" | "admin" | "inactive" | "setup"
export const USER_FILTERS: readonly UserFilter[] = ["all", "no2fa", "banned", "admin", "inactive", "setup"]

export type LogGroup = "bans" | "roles" | "deletions" | "sessions" | "instance"
export const LOG_GROUPS: readonly LogGroup[] = ["bans", "roles", "deletions", "sessions", "instance"]

/** Download of every account's sign-in data (the server writes it to the admin log). */
export const USERS_CSV_URL = "/api/admin/users.csv"

export interface InstanceOverview {
  users: number
  newThisWeek: number
  active: number
  withoutProtection: number
  banned: number
  activePerDay: { date: string; users: number }[]
  /** Running bans, the ones that end soonest first (at most 3). */
  bans: { id: string; name: string; expiresAt: number | null; reason: string | null }[]
}

export interface LogEntry {
  id: string
  action: string
  actor: { id: string; name: string | null }
  target: { id: string; name: string | null } | null
  detail: Record<string, unknown> | null
  createdAt: number
}

export interface AuditLog {
  total: number
  page: number
  pageSize: number
  entries: LogEntry[]
}

export interface InstanceStatus {
  registration: { enabled: boolean; open: boolean }
  mail: { provider: string; from: string | null; replyTo: string | null; error: string | null }
  signIn: { providers: { id: string; name: string | null; state: "ok" | "secret_missing" | "invalid"; linked: number }[] }
  turnstile: { enabled: boolean; configured: boolean }
  push: { configured: boolean; subscriptions: number }
  admins: { fallbackIds: number }
  version: { app: string; commit: string | null; migration: string | null }
  appUrl: string
}

export interface AdminUserRow {
  id: string
  email: string
  username: string | null
  createdAt: number
  lastLoginAt: number | null
  setupDone: boolean
  admin: boolean
  banned: boolean
  twoFactor: boolean
  methods: { password: boolean; passkeys: number; providers: string[] }
}

export interface UserList {
  total: number
  page: number
  pageSize: number
  counts: Record<UserFilter, number>
  users: AdminUserRow[]
}

export interface AdminUserDetail {
  id: string
  email: string
  username: string | null
  createdAt: number
  lastLoginAt: number | null
  setupDone: boolean
  role: "user" | "admin"
  fixedAdmin: boolean
  banned: boolean
  banReason: string | null
  banExpires: number | null
  isSelf: boolean
  security: { password: { setAt: number } | null; twoFactor: boolean; passkeys: number; providers: string[]; recoveryCodes: number }
  sessions: { id: string; userAgent: string | null; createdAt: number; lastSeenAt: number }[]
  usage: { reviews: number; cardsLearned: number; sessions: number; activeDates: string[]; bestScores: number[] }
  audit: { id: string; action: string; actor: string | null; detail: Record<string, unknown> | null; createdAt: number }[]
}

async function get<T>(path: string): Promise<T> {
  const { data, error } = await apiFetch<T>(path)
  if (error) throw error
  return data
}

export const adminOverviewQuery = queryOptions({
  queryKey: ["admin", "overview"],
  queryFn: () => get<InstanceOverview>("/api/admin/overview"),
  retry: false,
})

export function adminUsersQuery(params: { q: string; filter: UserFilter; page: number }) {
  const search = new URLSearchParams({ q: params.q, filter: params.filter, page: String(params.page) })
  return queryOptions({
    queryKey: ["admin", "users", params],
    queryFn: () => get<UserList>(`/api/admin/users?${search}`),
    placeholderData: keepPreviousData,
    retry: false,
  })
}

export function adminLogQuery(params: { group: LogGroup | null; q: string; page: number }) {
  const search = new URLSearchParams({ q: params.q, page: String(params.page) })
  if (params.group) search.set("group", params.group)
  return queryOptions({
    queryKey: ["admin", "log", params],
    queryFn: () => get<AuditLog>(`/api/admin/log?${search}`),
    placeholderData: keepPreviousData,
    retry: false,
  })
}

export const adminInstanceQuery = queryOptions({
  queryKey: ["admin", "instance"],
  queryFn: () => get<InstanceStatus>("/api/admin/instance"),
  retry: false,
})

/** Sends a test mail to the admin's own address. */
export async function sendTestMail(): Promise<{ to: string } | ApiError> {
  const { data, error } = await apiFetch<{ ok: true; to: string }>("/api/admin/test-mail", { body: {} })
  return error ?? { to: data.to }
}

export function adminUserQuery(id: string) {
  return queryOptions({
    queryKey: ["admin", "user", id],
    queryFn: () => get<AdminUserDetail>(`/api/admin/users/${encodeURIComponent(id)}`),
    retry: false,
  })
}

export type AdminAction = "ban" | "unban" | "revoke-sessions" | "role" | "delete"

export async function adminAction(userId: string, action: AdminAction, body: Record<string, unknown> = {}): Promise<ApiError | null> {
  const { error } = await apiFetch<{ ok: true }>(`/api/admin/users/${encodeURIComponent(userId)}/${action}`, { body })
  return error
}

/** "Chrome · macOS" from a user agent, or null. */
export function describeAgent(agent: string | null): string | null {
  if (!agent) return null
  const browser = /Edg\//.test(agent) ? "Edge" : /Firefox\//.test(agent) ? "Firefox" : /Chrome\//.test(agent) ? "Chrome" : /Safari\//.test(agent) ? "Safari" : null
  const system = /iPhone|iPad/.test(agent) ? "iOS" : /Android/.test(agent) ? "Android" : /Mac OS X/.test(agent) ? "macOS" : /Windows/.test(agent) ? "Windows" : /Linux/.test(agent) ? "Linux" : null
  return [browser, system].filter(Boolean).join(" · ") || null
}
