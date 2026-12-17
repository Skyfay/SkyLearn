import { useEffect } from "react"
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query"
import type { Appearance, ThemePreference } from "@shared/appearance"
import type { UserAccent } from "@shared/instance"
import { getLocale, setLocale, type Locale } from "@/paraglide/runtime.js"
import { applyLocaleChoice, rememberLocaleChoice, type LocaleChoice } from "./locale"
import { apiFetch } from "./api"
import { isRestricted, overviewQuery, sessionQuery } from "./session"
import { getThemePreference, setThemePreference, useTheme } from "./theme"
import { getAccentChoice, setAccentChoice, useAccentChoice } from "./accent"

// Language, theme and accent follow the account: a change while signed in is stored with it, and a device
// takes the account's choice once per page load (so a new device starts with it). Guests keep their
// choice on the device only.

async function saveAppearance(
  queryClient: QueryClient,
  changes: { locale?: LocaleChoice; theme?: ThemePreference; accent?: UserAccent | "instance" },
): Promise<void> {
  const session = queryClient.getQueryData(sessionQuery.queryKey)
  if (!session || isRestricted(session)) return
  const result = await apiFetch("/api/auth/account/appearance", { body: changes })
  if (result.error) return
  const saved: Partial<Appearance> = {
    ...(changes.theme ? { theme: changes.theme } : {}),
    ...(changes.locale ? { locale: changes.locale === "auto" ? null : changes.locale } : {}),
    ...(changes.accent ? { accent: changes.accent === "instance" ? null : changes.accent } : {}),
  }
  queryClient.setQueryData(overviewQuery.queryKey, (old) => old && { ...old, appearance: { ...old.appearance, ...saved } })
}

/** Theme, language and accent with setters that also store the choice with the account. */
export function useAppearance() {
  const queryClient = useQueryClient()
  const { theme, preference, toggle } = useTheme()
  const accent = useAccentChoice()
  const setTheme = (next: ThemePreference) => {
    setThemePreference(next)
    void saveAppearance(queryClient, { theme: next })
  }
  return {
    theme,
    preference,
    setTheme,
    /** The user's accent, a preset or a hex colour; null follows the instance. */
    accent,
    setAccent: (next: UserAccent | null) => {
      setAccentChoice(next)
      void saveAppearance(queryClient, { accent: next ?? "instance" })
    },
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

/** Takes the account's language, theme and accent on this device, once per page load and account. */
export function useAccountAppearance() {
  const { data: session } = useQuery(sessionQuery)
  const signedIn = !!session && !isRestricted(session)
  const { data: overview } = useQuery({ ...overviewQuery, enabled: signedIn })
  const userId = session?.user.id ?? null
  useEffect(() => {
    if (!overview?.appearance || !userId || appliedFor === userId) return
    appliedFor = userId
    const { locale, theme, accent } = overview.appearance
    if (theme && theme !== getThemePreference()) setThemePreference(theme)
    if (accent !== getAccentChoice()) setAccentChoice(accent)
    if (locale) {
      rememberLocaleChoice(locale as Locale)
      if (locale !== getLocale()) void setLocale(locale as Locale)
    }
  }, [overview, userId])
}
