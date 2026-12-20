// What makes one SkyLearn instance different from another: its name, logo, accent colour, whether
// it shows the public start page, and the operator's links and notes. The Worker reads it from its
// environment (wrangler.jsonc vars, see readInstance()) and hands it to the SPA inside index.html
// (src/worker/html.ts), so the first paint already has the right name and colour.

import type { OidcProviderInfo } from "./oidc"

/** Shown everywhere when the instance sets no name of its own. */
export const DEFAULT_APP_NAME = "SkyLearn"

/** Accent colours with light and dark values in src/client/styles.css (`[data-accent="<id>"]`). */
export const ACCENTS = ["indigo", "ultramarine", "cobalt", "violet", "purple", "coral", "teal", "green"] as const
export type AccentId = (typeof ACCENTS)[number]
export const DEFAULT_ACCENT: AccentId = "indigo"
/** The dark-theme value of each preset as in styles.css (a test keeps them equal), for pictures drawn outside the page (link previews). */
export const ACCENT_DARK: Record<AccentId, string> = {
  indigo: "#5b5ef0",
  ultramarine: "#4d5eff",
  cobalt: "#4565ee",
  violet: "#7f4ff5",
  purple: "#c050e0",
  coral: "#f2605a",
  teal: "#14b3a2",
  green: "#34c66f",
}

/** A text the operator gives either once for every language or per locale ({ "en": …, "de": … }). */
export type LocalizedText = string | Record<string, string>

export interface InstanceLink {
  label: LocalizedText
  url: string
}

/** A column of the operator's links in the start page footer (FOOTER_COLUMNS). */
export interface FooterColumn {
  title: LocalizedText
  links: InstanceLink[]
}

/** Who runs the instance, named at the bottom of the start page ("A project by …"). */
export interface InstanceOperator {
  name: string
  url: string | null
}

/** Limits of FOOTER_COLUMNS: more would not fit the footer's row. */
export const MAX_FOOTER_COLUMNS = 3
export const MAX_FOOTER_LINKS = 8

export interface Instance {
  name: string
  /** URL of a square logo (SVG or PNG) that replaces the built-in mark; null keeps the mark. */
  logoUrl: string | null
  /** A preset id, or a hex colour (#rrggbb) for which the SPA derives the tokens. */
  accent: AccentId | `#${string}`
  /** Text colour on a hex accent (white or near-black); null for presets, which bring their own. */
  accentForeground: string | null
  /** The public start page at "/"; without it "/" leads to the app (sign-in for guests). */
  landingPage: boolean
  /** Learning without an account (GUEST_MODE, on unless "false"); without it guests are sent to sign in. */
  guestMode: boolean
  /** The operator's own link columns in the start page footer, between "More" and "Legal". */
  footerColumns: FooterColumn[]
  /** One line in the start page footer, under the tagline ("Made in Switzerland"). */
  footerNote: LocalizedText | null
  /** Where people can support the instance (GitHub Sponsors, Ko-fi, ...); a "Sponsor" link in the footer. */
  sponsorUrl: string | null
  /** Who runs the instance; null leaves the footer's "A project by …" out. */
  operator: InstanceOperator | null
  /** Address users can write to; taken from MAIL_REPLY_TO. */
  supportEmail: string | null
  /** The OpenID Connect sign-in providers. The Worker fills them in (src/worker/html.ts), since they
   * depend on secrets; readInstance() leaves the list empty. */
  oidcProviders: OidcProviderInfo[]
  /** Privacy policy and imprint elsewhere; null: the instance's own page, if admins wrote one. */
  privacyUrl: string | null
  imprintUrl: string | null
}

/** The environment variables readInstance() looks at; every one is optional. */
export interface InstanceEnv {
  APP_NAME?: unknown
  APP_LOGO_URL?: unknown
  ACCENT_COLOR?: unknown
  LANDING_PAGE?: unknown
  GUEST_MODE?: unknown
  FOOTER_COLUMNS?: unknown
  FOOTER_NOTE?: unknown
  SPONSOR_URL?: unknown
  OPERATOR_NAME?: unknown
  OPERATOR_URL?: unknown
  MAIL_REPLY_TO?: unknown
  PRIVACY_URL?: unknown
  IMPRINT_URL?: unknown
}

const HEX = /^#[0-9a-f]{6}$/i

export function isAccentId(value: unknown): value is AccentId {
  return typeof value === "string" && (ACCENTS as readonly string[]).includes(value)
}

export function parseAccent(value: unknown): Instance["accent"] {
  if (typeof value !== "string") return DEFAULT_ACCENT
  const trimmed = value.trim().toLowerCase()
  if (isAccentId(trimmed)) return trimmed
  if (HEX.test(trimmed)) return trimmed as `#${string}`
  return DEFAULT_ACCENT
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

/** Only absolute http(s) URLs or paths on this origin; anything else (javascript:, data:) is dropped. */
export function safeUrl(value: unknown): string | null {
  const raw = text(value)
  if (!raw) return null
  if (raw.startsWith("/") && !raw.startsWith("//")) return raw
  try {
    const url = new URL(raw)
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null
  } catch {
    return null
  }
}

/** Vars may hold JSON as a string (Docker, .dev.vars) or as a value (wrangler.jsonc). */
function json(value: unknown): unknown {
  if (typeof value !== "string") return value
  const trimmed = value.trim()
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return value
  try {
    return JSON.parse(trimmed)
  } catch {
    return null
  }
}

function localized(value: unknown): LocalizedText | null {
  const parsed = json(value)
  if (typeof parsed === "string") return text(parsed)
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null
  const entries = Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string" && !!entry[1].trim())
  return entries.length ? Object.fromEntries(entries.map(([key, val]) => [key, val.trim()])) : null
}

function links(value: unknown): InstanceLink[] {
  const parsed = json(value)
  if (!Array.isArray(parsed)) return []
  return parsed.flatMap((item) => {
    if (!item || typeof item !== "object") return []
    const label = localized((item as { label?: unknown }).label)
    const url = safeUrl((item as { url?: unknown }).url)
    return label && url ? [{ label, url }] : []
  })
}

/** FOOTER_COLUMNS: `[{ "title": …, "links": [{ "label": …, "url": … }] }]`; columns without a title or links are dropped. */
function footerColumns(value: unknown): FooterColumn[] {
  const parsed = json(value)
  if (!Array.isArray(parsed)) return []
  return parsed
    .flatMap((item: unknown) => {
      if (!item || typeof item !== "object") return []
      const title = localized((item as { title?: unknown }).title)
      const columnLinks = links((item as { links?: unknown }).links).slice(0, MAX_FOOTER_LINKS)
      return title && columnLinks.length ? [{ title, links: columnLinks }] : []
    })
    .slice(0, MAX_FOOTER_COLUMNS)
}

function operator(env: InstanceEnv): InstanceOperator | null {
  const name = text(env.OPERATOR_NAME)?.slice(0, 60)
  return name ? { name, url: safeUrl(env.OPERATOR_URL) } : null
}

export function readInstance(env: InstanceEnv): Instance {
  const accent = parseAccent(env.ACCENT_COLOR)
  return {
    name: text(env.APP_NAME)?.slice(0, 40) ?? DEFAULT_APP_NAME,
    logoUrl: safeUrl(env.APP_LOGO_URL),
    accent,
    accentForeground: isAccentId(accent) ? null : foregroundFor(accent),
    landingPage: env.LANDING_PAGE === true || env.LANDING_PAGE === "true",
    guestMode: env.GUEST_MODE !== false && String(env.GUEST_MODE ?? "").trim().toLowerCase() !== "false",
    footerColumns: footerColumns(env.FOOTER_COLUMNS),
    footerNote: localized(env.FOOTER_NOTE),
    sponsorUrl: safeUrl(env.SPONSOR_URL),
    operator: operator(env),
    supportEmail: text(env.MAIL_REPLY_TO),
    oidcProviders: [],
    privacyUrl: safeUrl(env.PRIVACY_URL),
    imprintUrl: safeUrl(env.IMPRINT_URL),
  }
}

/** The text for a locale: its own entry, else English, else the first one given. */
export function localize(value: LocalizedText, locale: string): string
export function localize(value: LocalizedText | null, locale: string): string | null
export function localize(value: LocalizedText | null, locale: string): string | null {
  if (value === null || typeof value === "string") return value
  return value[locale] ?? value.en ?? Object.values(value)[0] ?? null
}

/** Readable text on a background colour: white or near-black, whichever contrasts more (WCAG). */
export function foregroundFor(hex: string): "#ffffff" | "#0b0b0d" {
  const lum = relativeLuminance(hex)
  return contrastRatio(lum, 1) >= contrastRatio(lum, relativeLuminance("#0b0b0d")) ? "#ffffff" : "#0b0b0d"
}

/** An accent a user may pick: a preset or their own hex colour (#rrggbb, lower case). */
export type UserAccent = AccentId | `#${string}`

export function isHexColour(value: unknown): value is `#${string}` {
  return typeof value === "string" && HEX.test(value)
}

export function isUserAccent(value: unknown): value is UserAccent {
  return isAccentId(value) || (isHexColour(value) && value === value.toLowerCase())
}

/** Card colours of the light and dark theme (src/client/styles.css), which an accent sits on. */
const CARD_LIGHT = "#ffffff"
const CARD_DARK = "#141417"

/**
 * Whether one hex colour works as the accent in both themes: its text (white or near-black) stays
 * readable (4.5:1), and buttons and highlights stand out from the light and the dark cards (2:1).
 * "light": too light for the light theme; "dark": too dark for the dark theme.
 */
export function accentProblem(hex: string): "light" | "dark" | "text" | null {
  const lum = relativeLuminance(hex)
  if (contrastRatio(lum, relativeLuminance(CARD_LIGHT)) < 2) return "light"
  if (contrastRatio(lum, relativeLuminance(CARD_DARK)) < 2) return "dark"
  if (contrastRatio(lum, relativeLuminance(foregroundFor(hex))) < 4.5) return "text"
  return null
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

export function contrastRatio(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
}
