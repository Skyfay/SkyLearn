// Workers static assets (`env.ASSETS`) for the Node server: the files of the Vite build
// (dist/client) with the headers of its `_headers` file and ETags (the server compresses). As on
// Cloudflare (not_found_handling "none"), a missing file is a 404; the SPA fallback stays in
// src/worker/html.ts.

import { createHash } from "node:crypto"
import { readFileSync, statSync } from "node:fs"
import path from "node:path"

const TYPES: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
  ".xml": "application/xml",
  ".wasm": "application/wasm",
  ".map": "application/json",
}

/** Files of the build that configure Workers static assets; never served. */
const CONFIG_FILES = new Set(["_headers", "_redirects", "_routes.json"])

export interface HeaderRule {
  /** A path, or a prefix when it ends in "*". */
  pattern: string
  headers: [string, string][]
}

/** Parses a `_headers` file (path lines, indented "Name: value" lines, # comments). */
export function parseHeaders(text: string): HeaderRule[] {
  const rules: HeaderRule[] = []
  let current: HeaderRule | null = null
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim() || line.trim().startsWith("#")) continue
    if (!/^\s/.test(line)) {
      current = { pattern: line.trim(), headers: [] }
      rules.push(current)
      continue
    }
    const separator = line.indexOf(":")
    if (!current || separator < 0) continue
    current.headers.push([line.slice(0, separator).trim(), line.slice(separator + 1).trim()])
  }
  return rules
}

/**
 * The headers of a `_headers` file for an instance served over plain http (APP_URL http://, e.g.
 * a test instance on a private network): browsers would fetch every file over https because of
 * the CSP's upgrade-insecure-requests, so the page stays blank. HSTS means nothing there either.
 */
export function withoutHttpsOnly(rules: HeaderRule[]): HeaderRule[] {
  return rules.map((rule) => ({
    pattern: rule.pattern,
    headers: rule.headers
      .filter(([name]) => name.toLowerCase() !== "strict-transport-security")
      .map(([name, value]): [string, string] =>
        name.toLowerCase() === "content-security-policy"
          ? [name, value.split(";").map((part) => part.trim()).filter((part) => part && part.toLowerCase() !== "upgrade-insecure-requests").join("; ")]
          : [name, value],
      ),
  }))
}

export function matches(pattern: string, pathname: string): boolean {
  return pattern.endsWith("*") ? pathname.startsWith(pattern.slice(0, -1)) : pathname === pattern
}

interface CachedFile {
  mtimeMs: number
  size: number
  body: Buffer
  etag: string
}

export class StaticAssets {
  private readonly rules: HeaderRule[]
  private readonly cache = new Map<string, CachedFile>()

  constructor(
    private readonly root: string,
    options: { plainHttp?: boolean } = {},
  ) {
    let headersFile = ""
    try {
      headersFile = readFileSync(path.join(root, "_headers"), "utf8")
    } catch {
      // no _headers file: no extra headers
    }
    const rules = parseHeaders(headersFile)
    this.rules = options.plainHttp ? withoutHttpsOnly(rules) : rules
  }

  /** The file for a URL path, or null (outside the root, missing, a directory, a dot file). */
  private resolve(pathname: string): string | null {
    let decoded: string
    try {
      decoded = decodeURIComponent(pathname)
    } catch {
      return null
    }
    if (decoded.includes("\0")) return null
    if (decoded.endsWith("/")) decoded += "index.html"
    const file = path.resolve(this.root, "." + path.posix.normalize("/" + decoded))
    if (!file.startsWith(this.root + path.sep)) return null
    // Config files of Workers static assets and dot files are not content.
    if (CONFIG_FILES.has(path.relative(this.root, file)) || path.basename(file).startsWith(".")) return null
    return file
  }

  private load(file: string): CachedFile | null {
    let stat
    try {
      stat = statSync(file)
    } catch {
      return null
    }
    if (!stat.isFile()) return null
    const cached = this.cache.get(file)
    if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached
    const body = readFileSync(file)
    const entry: CachedFile = {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      body,
      etag: `"${createHash("sha1").update(body).digest("base64url").slice(0, 22)}"`,
    }
    // Small files stay in memory; large ones (map data) are read again when they change.
    if (this.cache.size > 2000) this.cache.clear()
    this.cache.set(file, entry)
    return entry
  }

  async fetch(input: Request | string): Promise<Response> {
    const request = typeof input === "string" ? new Request(input) : input
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405 })
    const { pathname } = new URL(request.url)
    const file = this.resolve(pathname)
    const entry = file ? this.load(file) : null
    if (!file || !entry) return new Response("Not found", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } })

    const headers = new Headers()
    for (const rule of this.rules) if (matches(rule.pattern, pathname)) for (const [name, value] of rule.headers) headers.set(name, value)
    const type = TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream"
    headers.set("Content-Type", type)
    headers.set("ETag", entry.etag)
    if (!headers.has("Cache-Control")) headers.set("Cache-Control", "public, max-age=0, must-revalidate")

    if (request.headers.get("If-None-Match")?.split(",").some((tag) => tag.trim().replace(/^W\//, "") === entry.etag)) {
      return new Response(null, { status: 304, headers })
    }

    headers.set("Content-Length", String(entry.size))
    return new Response(request.method === "HEAD" ? null : new Uint8Array(entry.body), { status: 200, headers })
  }
}

export function asFetcher(assets: StaticAssets): Fetcher {
  return assets as unknown as Fetcher
}
