// The legal pages an instance can have. Each one is either a link elsewhere (PRIVACY_URL,
// IMPRINT_URL) or Markdown that admins write in the admin area, one text per language.

export const LEGAL_KINDS = ["privacy", "imprint"] as const
export type LegalKind = (typeof LEGAL_KINDS)[number]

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
