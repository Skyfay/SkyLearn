import { isAccentId, readInstance, type Instance } from "@shared/instance"
import { publicOidcProviders } from "./auth/oidc"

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

function shortHash(value: string): string {
  let hash = 5381
  for (let i = 0; i < value.length; i++) hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0
  return hash.toString(36)
}

/** index.html (or any other HTML asset) with the instance's settings written in; unknown pages get index.html. */
export async function servePage(request: Request, env: Env): Promise<Response> {
  let response = await env.ASSETS.fetch(request)
  // The SPA fallback lives here, not in wrangler.jsonc (not_found_handling stays "none"): there it
  // would also answer a missing /assets/* chunk with index.html under the immutable cache header of
  // public/_headers, and a request made while a deploy spreads would keep that HTML for a year.
  if (response.status === 404) response = await env.ASSETS.fetch(new Request(new URL("/", request.url), request))
  if (!response.headers.get("Content-Type")?.includes("text/html")) return response
  const instance = instanceFromEnv(env)
  const accent = isAccentId(instance.accent) ? instance.accent : "custom"
  let rewriter = new HTMLRewriter()
    .on("html", {
      element(el) {
        el.setAttribute("data-accent", accent)
      },
    })
    .on("head", {
      element(el) {
        // First in <head>: public/theme-init.js reads it right after.
        el.prepend(`<meta name="${INSTANCE_META}" content="${escapeAttribute(JSON.stringify(instance))}">`, { html: true })
      },
    })
    .on("title", {
      element(el) {
        el.setInnerContent(instance.name)
      },
    })
  if (instance.logoUrl) {
    const logo = instance.logoUrl
    rewriter = rewriter.on('link[rel="icon"], link[rel="apple-touch-icon"]', {
      element(el) {
        el.setAttribute("href", logo)
        el.removeAttribute("sizes")
        el.removeAttribute("type")
      },
    })
  }
  const page = rewriter.transform(response)
  const headers = new Headers(page.headers)
  // The settings can change with a deploy; the page itself is small.
  headers.set("Cache-Control", "no-cache")
  return new Response(page.body, { status: page.status, statusText: page.statusText, headers })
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
