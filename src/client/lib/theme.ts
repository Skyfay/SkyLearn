import { useSyncExternalStore } from "react"
import type { ThemePreference } from "@shared/appearance"

const STORAGE_KEY = "skylearn-theme"
export type Theme = "dark" | "light"
export { THEME_PREFERENCES, type ThemePreference } from "@shared/appearance"

// Dark is the default; public/theme-init.js applies the saved choice before the first paint.
// The choice is kept on this device (localStorage), shared by every component through this store;
// lib/appearance.ts also keeps it with the account.

const darkQuery = () => window.matchMedia("(prefers-color-scheme: dark)")
const listeners = new Set<() => void>()

function readPreference(): ThemePreference {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved === "light" || saved === "system") return saved
  } catch {
    // Storage blocked: keep the default.
  }
  return "dark"
}

let preference: ThemePreference = readPreference()

function resolvedTheme(): Theme {
  if (preference !== "system") return preference
  return darkQuery().matches ? "dark" : "light"
}

function apply() {
  document.documentElement.classList.toggle("dark", resolvedTheme() === "dark")
  for (const listener of listeners) listener()
}

darkQuery().addEventListener("change", () => {
  if (preference === "system") apply()
})

export const getThemePreference = () => preference

export function setThemePreference(next: ThemePreference) {
  preference = next
  try {
    if (next === "dark") localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Storage blocked: the choice lasts until reload.
  }
  apply()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useTheme() {
  const theme = useSyncExternalStore(subscribe, resolvedTheme)
  const current = useSyncExternalStore(subscribe, () => preference)
  return {
    theme,
    preference: current,
    setPreference: setThemePreference,
    toggle: () => setThemePreference(theme === "dark" ? "light" : "dark"),
  }
}
