// The legal pages an instance can have. Each one is either a link elsewhere (PRIVACY_URL,
// IMPRINT_URL, or a link admins set) or Markdown that admins write in the admin area: one text for
// every language (ALL_LOCALES) and/or one per language, which goes first.

export const LEGAL_KINDS = ["privacy", "imprint"] as const
export type LegalKind = (typeof LEGAL_KINDS)[number]

/** The locale of a text that applies to every language without a text of its own. */
export const ALL_LOCALES = "*"

/** Longest URL an admin can link a page to. */
export const LEGAL_URL_MAX_CHARS = 2000

/** Only absolute https or http URLs; anything else (relative, javascript:, data:) is refused. */
export function legalUrl(value: string): string | null {
  try {
    const url = new URL(value.trim())
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null
  } catch {
    return null
  }
}

/** Longest text an admin can save for one page and language. */
export const LEGAL_MAX_CHARS = 60_000

export function isLegalKind(value: unknown): value is LegalKind {
  return typeof value === "string" && (LEGAL_KINDS as readonly string[]).includes(value)
}

/** Where each page is: an external URL, our own page (in which languages), or nowhere. */
export type LegalLinks = Record<LegalKind, { url: string | null; locales: string[] }>

export interface LegalPage {
  kind: LegalKind
  locale: string
  body: string
  updatedAt: string
}

/** Where admins pointed a page instead of writing it. */
export interface LegalLink {
  kind: LegalKind
  url: string
  updatedAt: string
}
