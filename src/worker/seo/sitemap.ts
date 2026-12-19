import type { Instance } from "@shared/instance"
import { createPrisma } from "../db/client"
import { legalLocales } from "../db/legal"
import { listIndexableProfiles } from "../db/profile"
import { localizedHref, locales, type ContentIndex, type SeoSettings } from "./pages"

// /robots.txt and /sitemap.xml. The sitemap lists every public page in every language, each with
// its language versions (hreflang), on the instance's own address (APP_URL).

export interface SitemapContext {
  env: Env
  instance: Instance
  content: ContentIndex | null
}

/** A public page by its path without locale prefix; every language of the app has it. */
export interface SitemapEntry {
  path: string
  /** ISO date of the last change, when the source knows it. */
  lastModified?: string
}

/**
 * Where the sitemap's pages come from. Each source lists only pages anyone may open without an
 * account: public user profiles only when their owners allow search engines (and never for an
 * account that is private, unfinished or banned).
 */
export type SitemapSource = (context: SitemapContext) => Promise<SitemapEntry[]> | SitemapEntry[]

const startPage: SitemapSource = ({ instance }) => (instance.landingPage ? [{ path: "/" }] : [])

export const topicPages: SitemapSource = ({ content, instance }) => {
  if (!content || !instance.guestMode) return []
  const collections = [...new Set(content.packs.map((pack) => pack.collection))]
  return [{ path: "/topics" }, ...collections.map((id) => ({ path: `/collections/${id}` })), ...content.packs.map((pack) => ({ path: `/topics/${pack.id}` }))]
}

/** The legal pages admins wrote; pages kept on another site (PRIVACY_URL, IMPRINT_URL) are not ours. */
const legalPages: SitemapSource = async ({ env, instance }) => {
  const prisma = createPrisma(env)
  try {
    const written = await legalLocales(prisma)
    return [
      ...(!instance.privacyUrl && written.privacy.length ? [{ path: "/privacy" }] : []),
      ...(!instance.imprintUrl && written.imprint.length ? [{ path: "/imprint" }] : []),
    ]
  } finally {
    await prisma.$disconnect()
  }
}

/** Public profiles whose owners let search engines index them. */
const profilePages: SitemapSource = async ({ env }) => {
  const prisma = createPrisma(env)
  try {
    const profiles = await listIndexableProfiles(prisma, new Date())
    return profiles.map((profile) => ({ path: `/user/${profile.username}`, lastModified: profile.updatedAt.toISOString().slice(0, 10) }))
  } finally {
    await prisma.$disconnect()
  }
}

export const SITEMAP_SOURCES: SitemapSource[] = [startPage, topicPages, legalPages, profilePages]

export async function sitemapXml(context: SitemapContext, settings: SeoSettings, sources = SITEMAP_SOURCES): Promise<string> {
  const entries = (await Promise.all(sources.map((source) => source(context)))).flat()
  const urls = entries.flatMap((entry) =>
    locales.map((locale) => {
      const alternates = locales.map((other) => `<xhtml:link rel="alternate" hreflang="${other}" href="${xml(localizedHref(settings.origin, entry.path, other))}"/>`)
      alternates.push(`<xhtml:link rel="alternate" hreflang="x-default" href="${xml(localizedHref(settings.origin, entry.path, "en"))}"/>`)
      const lastModified = entry.lastModified ? `<lastmod>${xml(entry.lastModified)}</lastmod>` : ""
      return `<url><loc>${xml(localizedHref(settings.origin, entry.path, locale))}</loc>${lastModified}${alternates.join("")}</url>`
    }),
  )
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${urls.join("\n")}\n</urlset>\n`
}

export function robotsTxt(settings: SeoSettings): string {
  if (!settings.indexing) return "User-agent: *\nDisallow: /\n"
  return `User-agent: *\nDisallow: /api/\n\nSitemap: ${settings.origin}/sitemap.xml\n`
}

function xml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
}
