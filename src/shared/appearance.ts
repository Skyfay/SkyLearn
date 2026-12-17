import { locales } from "./i18n"

/** Theme choices; "system" follows the device's light or dark setting. */
export const THEME_PREFERENCES = ["light", "dark", "system"] as const
export type ThemePreference = (typeof THEME_PREFERENCES)[number]

/** Language and theme kept with the account, so a new device starts with them. Null: never chosen. */
export interface Appearance {
  locale: string | null
  theme: ThemePreference | null
}

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === "string" && (THEME_PREFERENCES as readonly string[]).includes(value)
}

export function readAppearance(row: { locale: string | null; theme: string | null }): Appearance {
  return {
    locale: row.locale && locales.includes(row.locale) ? row.locale : null,
    theme: isThemePreference(row.theme) ? row.theme : null,
  }
}
