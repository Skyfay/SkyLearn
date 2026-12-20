import { queryOptions, type QueryClient } from "@tanstack/react-query"
import type { Appearance } from "@shared/appearance"
import { apiFetch } from "./api"
import { authClient, type SessionData } from "./auth-client"
import { disablePush } from "./push"

// Session and account state through React Query, so route guards (beforeLoad) and components
// share one cached copy. Invalidate "session" after anything that signs in or out.

export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: async (): Promise<SessionData | null> => {
    const { data } = await authClient.getSession()
    return data ?? null
  },
  staleTime: 60_000,
})

/** The account's signed-in devices. */
export const sessionListQuery = queryOptions({
  queryKey: ["session", "list"],
  queryFn: async () => {
    const { data, error } = await authClient.listSessions()
    if (error) throw error
    return data
  },
})

export interface AccountOverview {
  email: string
  username: string | null
  usernameChangeAllowedAt: string | null
  onboardingCompleted: boolean
  restriction: "setup" | "recovery" | null
  twoFactorEnabled: boolean
  methods: { hasPassword: boolean; passkeyCount: number; linkedProviders: string[] }
  recoveryCodesLeft: number
  isAdmin: boolean
  appearance: Appearance
}

export const overviewQuery = queryOptions({
  queryKey: ["session", "overview"],
  queryFn: async () => {
    const { data, error } = await apiFetch<AccountOverview>("/api/auth/account/overview")
    if (error) throw error
    return data
  },
})

export interface PublicConfig {
  turnstileSiteKey: string | null
  /** False once REGISTRATION_ENABLED is "false" and the instance has its owner. */
  registrationOpen: boolean
  /** New accounts confirm their address with a code by email; false on instances without mail. */
  emailCodes: boolean
  /** A pull request preview: the sign-in page offers the test account. */
  previewLogin?: boolean
}

export const configQuery = queryOptions({
  queryKey: ["config"],
  queryFn: async () => {
    const { data } = await apiFetch<PublicConfig>("/api/config")
    return data ?? { turnstileSiteKey: null, registrationOpen: true, emailCodes: true }
  },
  staleTime: Infinity,
})

export function sessionRestriction(session: SessionData | null | undefined): string | null {
  return (session?.session as { restriction?: string | null } | undefined)?.restriction ?? null
}

export function isRestricted(session: SessionData | null | undefined): boolean {
  const restriction = sessionRestriction(session)
  return restriction === "setup" || restriction === "recovery"
}

export async function refreshSession(queryClient: QueryClient) {
  await queryClient.invalidateQueries({ queryKey: ["session"] })
  return queryClient.fetchQuery(sessionQuery)
}

export async function signOut(queryClient: QueryClient) {
  // This device should not get the account's pushes any more (best effort; offline it stays until
  // the push service drops it or the account signs in here again).
  await disablePush().catch(() => undefined)
  await authClient.signOut()
  queryClient.setQueryData(sessionQuery.queryKey, null)
  queryClient.removeQueries({ queryKey: ["session", "overview"] })
  queryClient.removeQueries({ queryKey: ["notifications"] })
}
