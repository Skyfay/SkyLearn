import { extractLocaleFromRequestWithStrategies, isLocale, type Locale } from "../client/paraglide/runtime.js"

/** Header the SPA sends with every API call: the locale it currently shows. */
export const LOCALE_HEADER = "x-skylearn-locale"

// Locale for server-generated text (mails). API URLs carry no locale prefix, so the URL strategy
// does not apply: the SPA's header first, then the Paraglide cookie, then Accept-Language.
export function requestLocale(request: Request | undefined): Locale {
  if (!request) return "en"
  const header = request.headers.get(LOCALE_HEADER)
  if (header && isLocale(header)) return header
  return extractLocaleFromRequestWithStrategies(request, ["cookie", "preferredLanguage", "baseLocale"])
}
