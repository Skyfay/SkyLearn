import { Fragment } from "react"
import { GlobeIcon, LanguagesIcon } from "lucide-react"
import usFlag from "flag-icons/flags/4x3/us.svg"
import deFlag from "flag-icons/flags/4x3/de.svg"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { useAppearance } from "@/lib/appearance"
import { localeChoice, type LocaleChoice } from "@/lib/locale"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale, locales } from "@/paraglide/runtime.js"

// Language names in their own language, so they read right whatever the UI language is.
export const LANGUAGE_NAMES: Record<string, string> = { en: "English", de: "Deutsch" }

// The flag shown next to each language. A language without one gets the globe.
const LANGUAGE_FLAGS: Record<string, string> = { en: usFlag, de: deFlag }

/** The flag of a language, or the globe for "auto". Decorative: the name stands next to it. */
export function LanguageFlag({ choice, className }: { choice: LocaleChoice; className?: string }) {
  const flag = choice === "auto" ? undefined : LANGUAGE_FLAGS[choice]
  if (!flag) return <GlobeIcon aria-hidden="true" className={cn("size-4 flex-none text-muted-foreground", className)} />
  return <img src={flag} alt="" aria-hidden="true" draggable={false} className={cn("h-3 w-4 flex-none rounded-[3px] object-cover", className)} />
}

/** "Auto" first, then every language, as options for a picker. */
export function languageOptions(): { id: LocaleChoice; title: string }[] {
  return [{ id: "auto", title: m.language_auto() }, ...locales.map((locale) => ({ id: locale, title: LANGUAGE_NAMES[locale] ?? locale }))]
}

/** The language menu of the top bars: the current language's code, and a list with flags. */
export function LanguageSwitch() {
  const { changeLocale } = useAppearance()
  const choice = localeChoice()
  const locale = getLocale()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            className="h-9 gap-1.5 rounded-[9px] bg-card px-2.5 font-mono text-xs font-semibold uppercase"
            aria-label={`${m.language_switch()}: ${choice === "auto" ? m.language_auto() : (LANGUAGE_NAMES[locale] ?? locale)}`}
          />
        }
      >
        <LanguagesIcon aria-hidden="true" />
        {locale}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-44">
        <DropdownMenuRadioGroup value={choice} onValueChange={(value) => changeLocale(value as LocaleChoice)}>
          {languageOptions().map(({ id, title }, index) => (
            <Fragment key={id}>
              <DropdownMenuRadioItem value={id} lang={id === "auto" ? undefined : id} className="gap-2.5">
                <LanguageFlag choice={id} />
                {title}
              </DropdownMenuRadioItem>
              {index === 0 && <DropdownMenuSeparator />}
            </Fragment>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
