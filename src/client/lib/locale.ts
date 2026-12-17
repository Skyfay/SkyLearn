import { baseLocale, extractLocaleFromUrl, isLocale, localizeHref, locales, setLocale, type Locale } from "@/paraglide/runtime.js"

// The language choice of this device: a language, or "auto" for the browser's language.
//
// The URL carries the language (/de/...), so links stay shareable. The choice lives in
// localStorage, because Paraglide writes its cookie on every visit with the language of the URL
// and so cannot tell a choice from a visit. On start the app moves to the chosen language:
// always for a chosen language, and for "auto" only from an address without a language prefix,
// so a /de/... link opened in an English browser stays German.

const STORAGE_KEY = "skylearn-locale"

export type LocaleChoice = Locale | "auto"

function read(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY)
  } catch {
    return null
  }
}

/** The stored choice; "auto" when none is stored. */
export function localeChoice(): LocaleChoice {
  const stored = read()
  return stored && isLocale(stored) ? stored : "auto"
}

/** The first of the browser's languages the app has, by language code ("de-CH" is "de"). */
export function browserLocale(): Locale {
  const wanted = typeof navigator === "undefined" ? [] : navigator.languages?.length ? navigator.languages : [navigator.language]
  for (const tag of wanted) {
    const code = tag?.toLowerCase().split("-")[0]
    const match = locales.find((locale) => locale === code)
    if (match) return match
  }
  return baseLocale
}

/** Stores the choice without changing the page (the account's language on a new device). */
export function rememberLocaleChoice(choice: LocaleChoice): void {
  try {
    if (choice === "auto") localStorage.removeItem(STORAGE_KEY)
    else localStorage.setItem(STORAGE_KEY, choice)
  } catch {
    // Private mode without storage: the choice holds for this page only.
  }
}

/** Stores the choice and switches to its language (a page load when the language changes). */
export function applyLocaleChoice(choice: LocaleChoice): void {
  rememberLocaleChoice(choice)
  void setLocale(choice === "auto" ? browserLocale() : choice)
}

/**
 * Call once before the app renders. Returns true when it is moving to another address, so the
 * caller can skip rendering.
 */
export function redirectToChosenLocale(): boolean {
  const href = window.location.href
  const current = extractLocaleFromUrl(href) ?? baseLocale
  const choice = localeChoice()
  let target: Locale | null = null
  if (choice !== "auto") target = choice
  else if (current === baseLocale && !hasLocalePrefix(window.location.pathname)) target = browserLocale()
  if (!target || target === current) return false
  const next = localizeHref(href, { locale: target })
  if (next === href) return false
  window.location.replace(next)
  return true
}

function hasLocalePrefix(pathname: string): boolean {
  const first = pathname.split("/")[1] ?? ""
  return first !== baseLocale && isLocale(first)
}
