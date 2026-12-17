import { LanguagesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { m } from "@/paraglide/messages.js"
import { useAppearance } from "@/lib/appearance"
import { getLocale, locales, type Locale } from "@/paraglide/runtime.js"

// Language names in their own language, so they read right whatever the UI language is.
export const LANGUAGE_NAMES: Record<string, string> = { en: "English", de: "Deutsch" }

export function LanguageSwitch() {
  const { changeLocale } = useAppearance()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={<Button variant="outline" size="icon" className="size-9 rounded-[9px] bg-card" aria-label={m.language_switch()} />}
      >
        <LanguagesIcon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={getLocale()} onValueChange={(value) => void changeLocale(value as Locale)}>
          {locales.map((locale) => (
            <DropdownMenuRadioItem key={locale} value={locale}>
              {LANGUAGE_NAMES[locale] ?? locale}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
