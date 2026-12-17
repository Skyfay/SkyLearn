import { useEffect } from "react"
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import type { Appearance, ThemePreference } from "@shared/appearance"
import { getLocale, setLocale, type Locale } from "@/paraglide/runtime.js"
import { applyLocaleChoice, rememberLocaleChoice, type LocaleChoice } from "./locale"
import { apiFetch } from "./api"
import { isRestricted, overviewQuery, sessionQuery } from "./session"
import { getThemePreference, setThemePreference, useTheme } from "./theme"

// Language and theme follow the account: a change while signed in is stored with it, and a device
// takes the account's choice once per page load (so a new device starts with it). Guests keep their
// choice on the device only.

async function saveAppearance(queryClient: QueryClient, changes: { locale?: LocaleChoice; theme?: ThemePreference }): Promise<void> {
  const session = queryClient.getQueryData(sessionQuery.queryKey)
  if (!session || isRestricted(session)) return
  const result = await apiFetch("/api/auth/account/appearance", { body: changes })
  if (result.error) return
  const saved: Partial<Appearance> = { ...changes, ...(changes.locale ? { locale: changes.locale === "auto" ? null : changes.locale } : {}) }
  queryClient.setQueryData(overviewQuery.queryKey, (old) => old && { ...old, appearance: { ...old.appearance, ...saved } })
}

/** Theme and language with setters that also store the choice with the account. */
export function useAppearance() {
  const queryClient = useQueryClient()
  const { theme, preference, toggle } = useTheme()
  const setTheme = (next: ThemePreference) => {
    setThemePreference(next)
    void saveAppearance(queryClient, { theme: next })
  }
  return {
    theme,
    preference,
    setTheme,
    toggleTheme: () => {
      toggle()
      void saveAppearance(queryClient, { theme: getThemePreference() })
    },
    /** Saves first: switching the language reloads the page. "auto" follows the browser. */
    changeLocale: async (choice: LocaleChoice) => {
      await saveAppearance(queryClient, { locale: choice })
      applyLocaleChoice(choice)
    },
  }
}

let appliedFor: string | null = null

/** Takes the account's language and theme on this device, once per page load and account. */
export function useAccountAppearance() {
  const { data: session } = useQuery(sessionQuery)
  const signedIn = !!session && !isRestricted(session)
  const { data: overview } = useQuery({ ...overviewQuery, enabled: signedIn })
  const userId = session?.user.id ?? null
  useEffect(() => {
    if (!overview?.appearance || !userId || appliedFor === userId) return
    appliedFor = userId
    const { locale, theme } = overview.appearance
    if (theme && theme !== getThemePreference()) setThemePreference(theme)
    if (locale) {
      rememberLocaleChoice(locale as Locale)
      if (locale !== getLocale()) void setLocale(locale as Locale)
    }
  }, [overview, userId])
}
