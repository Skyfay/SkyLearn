import { m } from "../../client/paraglide/messages.js"
import { deLocalizeUrl, extractLocaleFromUrl, locales, localizeUrl, type Locale } from "../../client/paraglide/runtime.js"
import { localize, type Instance } from "@shared/instance"

// What search engines and link previews learn about a page before the SPA runs: status, title,
// description, whether it may be indexed, its language versions and structured data. The Worker
// writes it into index.html (html.ts → renderPage), so the Node server of the Docker image gets the
// same head. Public pages are the start page, the topics and the legal pages; everything that
// belongs to an account (overview, sessions, settings, admin) and sign-in is noindex. Public
// profiles (/user/<username>) are indexed only when their owner allows it.

/** The parts of public/content/index.json the head needs. */
export interface ContentIndex {
  packs: { id: string; collection: string; title: Record<string, string>; itemCount: number }[]
}

export interface PageMeta {
  status: 200 | 404
  locale: Locale
  /** False: <meta name="robots" content="noindex"> and the X-Robots-Tag header. */
  index: boolean
  title: string
  description: string
  /** Path without locale prefix and query ("/topics/flags-europe"); canonical and hreflang build on it. */
  path: string
  breadcrumbs: { name: string; path: string }[]
  /** A page's own link preview image (public profiles), instead of the instance's. */
  image?: { url: string; width: number; height: number }
  /** og:type; "website" unless said otherwise. */
  type?: "website" | "profile"
}

/** What the head of a public profile needs; null when the name has no public profile. */
export interface ProfilePage {
  username: string
  indexable: boolean
  /** Path of the link preview image (profile/service.ts → ogImagePath). */
  image: string
}

/** The username in a profile path (/user/<username>), or null. */
export function profilePath(path: string): string | null {
  const match = /^\/user\/([^/]+)$/.exec(path)
  if (!match) return null
  try {
    return decodeURIComponent(match[1])
  } catch {
    return null
  }
}

/** Settings of the instance that only the head needs. */
export interface SeoSettings {
  /** Where the instance is reached (APP_URL), without trailing slash. */
  origin: string
  /** SEARCH_INDEXING "false": robots.txt disallows everything and every page is noindex. */
  indexing: boolean
  /** OG_IMAGE_URL: the link preview image; null picks one (seo/head.ts). */
  ogImage: string | null
}

export function seoSettings(env: Env, request: Request): SeoSettings {
  const vars = env as unknown as Record<string, unknown>
  let origin = new URL(request.url).origin
  try {
    if (typeof vars.APP_URL === "string" && vars.APP_URL.trim()) origin = new URL(vars.APP_URL.trim()).origin
  } catch {
    // An invalid APP_URL is reported elsewhere (auth, Node server); the request's origin is the best guess.
  }
  const og = typeof vars.OG_IMAGE_URL === "string" ? vars.OG_IMAGE_URL.trim() : ""
  return {
    origin,
    indexing: String(vars.SEARCH_INDEXING ?? "").trim().toLowerCase() !== "false",
    ogImage: og && (og.startsWith("https://") || og.startsWith("http://") || (og.startsWith("/") && !og.startsWith("//"))) ? og : null,
  }
}

/** A collection's name: the message collection_<id> the client uses too (components/learn/labels.ts). */
export function collectionTitle(id: string, locale: Locale): string {
  const message = (m as unknown as Record<string, unknown>)[`collection_${id.replace(/-/g, "_")}`]
  return typeof message === "function" ? (message as (inputs: object, options: { locale: Locale }) => string)({}, { locale }) : id
}

/** Pages that exist only for someone signed in, signing in or in a session: never indexed. */
const PRIVATE_PAGES = [/^\/(login|recover|welcome|dashboard|me|settings|stats)$/, /^\/learn(\/[^/]+)?$/, /^\/admin(\/(instance|legal|log|users(\/[^/]+)?))?$/]

/** The locale of a URL and the path without its prefix, without query and trailing slash. */
export function splitUrl(url: URL): { locale: Locale; path: string } {
  const locale = extractLocaleFromUrl(url) ?? "en"
  const path = deLocalizeUrl(url).pathname.replace(/\/+$/, "") || "/"
  return { locale, path }
}

/** The address of a path in a locale on this instance. */
export function localizedHref(origin: string, path: string, locale: Locale): string {
  return localizeUrl(new URL(path, origin), { locale }).href
}

export function describePage(url: URL, instance: Instance, settings: SeoSettings, content: ContentIndex | null, profile: ProfilePage | null = null): PageMeta {
  const { locale, path } = splitUrl(url)
  const app = instance.name
  const withApp = (title: string) => `${title} · ${app}`
  const base = { status: 200 as const, locale, path, index: false, breadcrumbs: [], title: app, description: m.landing_lead({ app }, { locale }) }
  const publicPage = (meta: Partial<PageMeta>): PageMeta => ({ ...base, ...meta, index: settings.indexing })
  const topics = { name: m.page_topics_title({}, { locale }), path: "/topics" }

  if (path === "/") {
    if (!instance.landingPage) return base
    return publicPage({ title: m.seo_landing_title({ app }, { locale }) })
  }
  // Without guest mode the topic pages need an account, so they stay out of search engines.
  if (!instance.guestMode && (path === "/topics" || /^\/(topics|collections)\/[^/]+$/.test(path))) return base
  if (path === "/topics") {
    return publicPage({ title: withApp(topics.name), description: m.seo_topics_description({ app }, { locale }), breadcrumbs: [topics] })
  }
  const pack = /^\/topics\/([^/]+)$/.exec(path)
  if (pack) {
    const found = content?.packs.find((p) => p.id === pack[1])
    // Without the content index (a broken deploy) the page still works in the SPA; keep it out of the index.
    if (!content) return base
    if (!found) return notFound(base, locale, withApp)
    const title = localize(found.title, locale)
    const collection = { name: collectionTitle(found.collection, locale), path: `/collections/${found.collection}` }
    return publicPage({
      title: withApp(title),
      description: m.seo_pack_description({ title, count: found.itemCount, app }, { locale }),
      breadcrumbs: [topics, collection, { name: title, path }],
    })
  }
  const collection = /^\/collections\/([^/]+)$/.exec(path)
  if (collection) {
    if (!content) return base
    const packs = content.packs.filter((p) => p.collection === collection[1])
    if (!packs.length) return notFound(base, locale, withApp)
    const name = collectionTitle(collection[1], locale)
    return publicPage({
      title: withApp(name),
      description: m.seo_collection_description({ collection: name, packs: packs.length, app }, { locale }),
      breadcrumbs: [topics, { name, path }],
    })
  }
  if (path === "/privacy" || path === "/imprint") {
    const kind = path === "/privacy" ? "privacy" : "imprint"
    const title = withApp(kind === "privacy" ? m.legal_privacy({}, { locale }) : m.legal_imprint({}, { locale }))
    // Kept on another site (PRIVACY_URL, IMPRINT_URL): the SPA only forwards there.
    if (kind === "privacy" ? instance.privacyUrl : instance.imprintUrl) return { ...base, title }
    return publicPage({ title })
  }
  if (profilePath(path) !== null) {
    // Private, unknown, unfinished and banned accounts get the same 404 as any missing page.
    if (!profile) return notFound(base, locale, withApp)
    return {
      ...base,
      path: `/user/${profile.username}`,
      index: settings.indexing && profile.indexable,
      type: "profile",
      title: withApp(profile.username),
      description: m.seo_profile_description({ name: profile.username, app }, { locale }),
      image: { url: new URL(profile.image, settings.origin).href, width: 1200, height: 630 },
    }
  }
  if (PRIVATE_PAGES.some((pattern) => pattern.test(path))) return base
  return notFound(base, locale, withApp)
}

function notFound(base: PageMeta, locale: Locale, withApp: (title: string) => string): PageMeta {
  return { ...base, status: 404, index: false, title: withApp(m.not_found_title({}, { locale })) }
}

export { locales }
