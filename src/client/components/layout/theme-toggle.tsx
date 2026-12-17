import { MoonIcon, SunIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useAppearance } from "@/lib/appearance"
import { m } from "@/paraglide/messages.js"

export function ThemeToggle() {
  const { theme, toggleTheme } = useAppearance()
  return (
    <Button variant="outline" size="icon" className="size-9 rounded-[9px] bg-card" onClick={toggleTheme} aria-label={m.theme_toggle()}>
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </Button>
  )
}
