import { DEFAULT_ACCENT, DEFAULT_APP_NAME, localize, type Instance, type LocalizedText } from "@shared/instance"
import { getLocale } from "@/paraglide/runtime.js"

// The instance's settings, written into index.html by the Worker (src/worker/html.ts). Read once:
// they only change with a deploy, and a deploy reloads the page.

const FALLBACK: Instance = {
  name: DEFAULT_APP_NAME,
  logoUrl: null,
  accent: DEFAULT_ACCENT,
  accentForeground: null,
  landingPage: false,
  guestMode: true,
  footerColumns: [],
  footerNote: null,
  sponsorUrl: null,
  operator: null,
  supportEmail: null,
  oidcProviders: [],
  privacyUrl: null,
  imprintUrl: null,
}

function read(): Instance {
  const content = document.querySelector('meta[name="skylearn-instance"]')?.getAttribute("content")
  if (!content) return FALLBACK
  try {
    return { ...FALLBACK, ...(JSON.parse(content) as Partial<Instance>) }
  } catch {
    return FALLBACK
  }
}

export const instance: Instance = read()

/** Parameter of the messages that name the instance ({app}). Pass it whole: `m.login_title(brand)`. */
export const brand = { app: instance.name } as const

/** An operator text (footer note, link label) in the current language. */
export function instanceText(value: LocalizedText): string
export function instanceText(value: LocalizedText | null): string | null
export function instanceText(value: LocalizedText | null): string | null {
  return localize(value, getLocale())
}
