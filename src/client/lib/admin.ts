import { keepPreviousData, queryOptions } from "@tanstack/react-query"
import { apiFetch, type ApiError } from "@/lib/api"

// The admin API (/api/admin/*). The server checks the role on every request; the route guard in
// the app only hides the pages.

export type UserFilter = "all" | "no2fa" | "banned" | "admin"

export interface InstanceOverview {
  users: number
  newThisWeek: number
  active: number
  withoutProtection: number
  banned: number
  activePerDay: { date: string; users: number }[]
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
