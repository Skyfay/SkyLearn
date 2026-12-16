import settings from "../../project.inlang/settings.json"

// The one list of languages. Paraglide (UI), the content build and the router all read
// project.inlang/settings.json; code that needs the list imports it from here.
export const locales = settings.locales as readonly string[]
export const baseLocale = settings.baseLocale

export function isLocale(value: string): boolean {
  return locales.includes(value)
}
