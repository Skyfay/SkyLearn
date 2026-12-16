import { useCallback, useState } from "react"

const STORAGE_KEY = "skylearn-theme"
export type Theme = "dark" | "light"

// Dark is the default; public/theme-init.js applies the saved choice before the first paint.
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.classList.contains("dark") ? "dark" : "light",
  )

  const toggle = useCallback(() => {
    const next: Theme = theme === "dark" ? "light" : "dark"
    document.documentElement.classList.toggle("dark", next === "dark")
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Storage blocked: the choice lasts until reload.
    }
    setTheme(next)
  }, [theme])

  return { theme, toggle }
}
