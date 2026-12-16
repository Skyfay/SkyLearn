import { MoonIcon, SunIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { useTheme } from "@/lib/theme"
import { m } from "@/paraglide/messages.js"

export function ThemeToggle() {
  const { theme, toggle } = useTheme()
  return (
    <Button variant="outline" size="icon" className="size-9 rounded-[9px] bg-card" onClick={toggle} aria-label={m.theme_toggle()}>
      {theme === "dark" ? <SunIcon /> : <MoonIcon />}
    </Button>
  )
}
