import { isAccentId, readInstance, type Instance } from "@shared/instance"
import { publicOidcProviders } from "./auth/oidc"
import { headTags } from "./seo/head"
import { createPrisma } from "./db/client"
import { limiterKey } from "./limiter-key"
import type { Locale } from "../client/paraglide/runtime.js"
import { describePage, profilePath, seoSettings, splitUrl, type ContentIndex, type ProfilePage } from "./seo/pages"

// Pages of the SPA pass through the Worker (wrangler.jsonc → assets.run_worker_first) so each
// instance gets its own name, logo and accent colour in index.html before the first paint, and its
// own web app manifest. Static files (scripts, content, flags) never reach the Worker.

/** Name of the meta tag that carries the instance settings to the SPA (src/client/lib/instance.ts). */
export const INSTANCE_META = "skylearn-instance"

/** Where the SPA loads the logo: an external logo goes through /brand/logo (serveLogo) so the CSP stays 'self'. */
export const LOGO_PATH = "/brand/logo"

/** The instance as the browser sees it. */
export function instanceFromEnv(env: Env): Instance {
  const instance = readInstance(env as unknown as Record<string, unknown>)
  if (instance.logoUrl && !instance.logoUrl.startsWith("/")) instance.logoUrl = `${LOGO_PATH}?v=${shortHash(instance.logoUrl)}`
  instance.oidcProviders = publicOidcProviders(env)
  return instance
}

const LOGO_TYPES = ["image/svg+xml", "image/png", "image/webp", "image/jpeg", "image/x-icon", "image/vnd.microsoft.icon"]

/** The operator's logo from APP_LOGO_URL, served from this origin. */
export async function serveLogo(env: Env): Promise<Response> {
  const source = readInstance(env as unknown as Record<string, unknown>).logoUrl
  if (!source || source.startsWith("/")) return new Response("Not found", { status: 404 })
  return proxyImage(source)
}

/** An image from another origin (logo, sign-in provider icon), served from this one. */
export async function proxyImage(source: string): Promise<Response> {
  const upstream = await fetch(source, { cf: { cacheTtl: 3600, cacheEverything: true } }).catch(() => null)
  const type = upstream?.headers.get("Content-Type")?.split(";")[0]?.trim().toLowerCase() ?? ""
  if (!upstream?.ok || !LOGO_TYPES.includes(type)) return new Response("Logo unavailable", { status: 502 })
  return new Response(upstream.body, {
    headers: {
      "Content-Type": type,
      "Cache-Control": "public, max-age=3600",
      // An SVG opened on its own must not run scripts in this origin.
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
    },
  })
}

export function shortHash(value: string): string {
  let hash = 5381
  for (let i = 0; i < value.length; i++) hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0
  return hash.toString(36)
}

/** index.html (or any other HTML asset) with the instance's settings and the page's head written in; unknown pages get index.html. */
export async function servePage(request: Request, env: Env): Promise<Response> {
  let response = await env.ASSETS.fetch(request)
  // The SPA fallback lives here, not in wrangler.jsonc (not_found_handling stays "none"): there it
  // would also answer a missing /assets/* chunk with index.html under the immutable cache header of
  // public/_headers, and a request made while a deploy spreads would keep that HTML for a year.
  const fallback = response.status === 404
  if (fallback) response = await env.ASSETS.fetch(new Request(new URL("/", request.url), request))
  if (!response.headers.get("Content-Type")?.includes("text/html")) return response
  const instance = instanceFromEnv(env)
  const settings = seoSettings(env, request)
  const url = new URL(request.url)
  // Only topic and collection pages need the packs.
  const { path, locale } = splitUrl(url)
  const content = /^\/(topics|collections)\/./.test(path) ? await loadContentIndex(request, env) : null
  const username = profilePath(path)
  // A profile page reads the database for anyone, so it counts against the per-IP API limit like
  // the profile API does.
  if (username !== null) {
    const { success } = await env.API_LIMITER.limit({ key: limiterKey(request.headers.get("cf-connecting-ip") ?? undefined) })
    if (!success) return new Response("Too many requests", { status: 429, headers: { "Retry-After": "60", "Content-Type": "text/plain; charset=utf-8" } })
  }
  const profile = username === null ? null : await profilePage(env, username, locale)
  const meta = describePage(url, instance, settings, content, profile)
  const page = renderPage(await response.text(), instance, { locale: meta.locale, title: meta.title, head: headTags(meta, instance, settings) })
  const headers = new Headers(response.headers)
  headers.delete("Content-Length")
  headers.delete("ETag")
  // The settings can change with a deploy; the page itself is small.
  headers.set("Cache-Control", "no-cache")
  if (!meta.index) headers.set("X-Robots-Tag", "noindex")
  const status = fallback && meta.status === 404 ? 404 : response.status
  return new Response(page, { status, statusText: status === 404 ? "Not Found" : response.statusText, headers })
}

/** The head of a public profile's page, or null when the name has none (also when it is private). */
async function profilePage(env: Env, username: string, locale: Locale): Promise<ProfilePage | null> {
  // Loaded on demand: the profile service pulls in the content index, which only the Worker build provides.
  const { loadPublicProfile, ogImagePath } = await import("./profile/service")
  const prisma = createPrisma(env)
  try {
    const loaded = await loadPublicProfile(prisma, username)
    return loaded && { username: loaded.owner.username, indexable: loaded.owner.indexable, image: ogImagePath(loaded.profile, locale) }
  } finally {
    await prisma.$disconnect()
  }
}

/** public/content/index.json (the packs), or null if it cannot be read. */
export async function loadContentIndex(request: Request, env: Env): Promise<ContentIndex | null> {
  const response = await env.ASSETS.fetch(new Request(new URL("/content/index.json", request.url))).catch(() => null)
  if (!response?.ok) return null
  const index = (await response.json().catch(() => null)) as ContentIndex | null
  return index && Array.isArray(index.packs) ? index : null
}

/** What renderPage writes for the page itself: its language, title and the tags of seo/head.ts. */
export interface PageHead {
  locale: string
  title: string
  head: string
}

/**
 * Writes the instance into the built index.html: the accent on <html>, the settings as the first
 * tag in <head> (public/theme-init.js reads it right after), the name as title and the logo as
 * icon. Plain string edits on the one page this repository builds, so the Worker and the Node
 * server (Docker image) render it the same way.
 */
export function renderPage(html: string, instance: Instance, head?: PageHead): string {
  const accent = isAccentId(instance.accent) ? instance.accent : "custom"
  let page = html
    .replace(/<html\b([^>]*)>/i, (_tag, attributes: string) => {
      const withAccent = withAttribute(attributes, "data-accent", accent)
      return `<html${head ? withAttribute(withAccent, "lang", head.locale) : withAccent}>`
    })
    .replace(/<head\b([^>]*)>/i, (tag) => `${tag}<meta name="${INSTANCE_META}" content="${escapeAttribute(JSON.stringify(instance))}">`)
    .replace(/<title\b([^>]*)>[\s\S]*?<\/title>/i, (_tag, attributes: string) => `<title${attributes}>${escapeText(head?.title ?? instance.name)}</title>`)
  // A function as replacement, so "$" in a text stays literal.
  if (head) page = page.replace(/<\/head>/i, () => `${head.head}</head>`)
  if (instance.logoUrl) {
    const logo = instance.logoUrl
    page = page.replace(/<link\b([^>]*)>/gi, (tag, attributes: string) => {
      if (!/\brel\s*=\s*["']?(icon|apple-touch-icon)["'\s>]/i.test(attributes + ">")) return tag
      let rest = withoutAttribute(withoutAttribute(attributes, "sizes"), "type")
      rest = withAttribute(rest, "href", logo)
      return `<link${rest}>`
    })
  }
  return page
}

const attributePattern = (name: string) => new RegExp(`\\s${name}\\s*=\\s*("[^"]*"|'[^']*'|[^\\s>]*)`, "i")

function withoutAttribute(attributes: string, name: string): string {
  return attributes.replace(attributePattern(name), "")
}

function withAttribute(attributes: string, name: string, value: string): string {
  const selfClosing = /\s*\/$/.exec(attributes)?.[0] ?? ""
  const rest = withoutAttribute(selfClosing ? attributes.slice(0, -selfClosing.length) : attributes, name)
  return `${rest} ${name}="${escapeAttribute(value)}"${selfClosing}`
}

function escapeText(value: string): string {
  return value.replace(/[&<>]/g, (ch) => `&#${ch.charCodeAt(0)};`)
}

/** The web app manifest with the instance's name and, if it has one, its logo. */
export function serveManifest(env: Env): Response {
  const instance = instanceFromEnv(env)
  const icons = instance.logoUrl
    ? [{ src: instance.logoUrl, sizes: "any", purpose: "any" }]
    : [
        { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
        { src: "/icons/maskable-192.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
        { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ]
  const manifest = {
    name: instance.name,
    short_name: instance.name,
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#0b0b0d",
    theme_color: "#0b0b0d",
    icons,
  }
  return new Response(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "public, max-age=300" },
  })
}

function escapeAttribute(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
}
