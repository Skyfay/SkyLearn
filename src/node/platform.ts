// What Cloudflare gives the Worker, built for Node: its env (bindings plus the settings from
// environment variables), its ExecutionContext, the routing of static paths and the cron. The
// limits, the static paths and the cron schedule come from wrangler.jsonc at build time
// (vite.server.config.ts), so both deployments behave alike.

import path from "node:path"
import { asFetcher, matches, StaticAssets } from "./assets"
import { asD1, type NodeD1Database } from "./d1"
import { asRateLimit, MemoryRateLimiter } from "./rate-limit"

/** From wrangler.jsonc, written in by vite.server.config.ts. */
export interface WranglerFacts {
  /** assets.run_worker_first: "/*" and the "!" exceptions served without the Worker. */
  runWorkerFirst: string[]
  ratelimits: { name: string; simple: { limit: number; period: number } }[]
  crons: string[]
  /** The names of wrangler.jsonc's vars: the Worker expects each to exist, here they default to "". */
  varNames: string[]
}

declare const __SKYLEARN_WRANGLER__: WranglerFacts

export function wranglerFacts(): WranglerFacts {
  return typeof __SKYLEARN_WRANGLER__ === "undefined" ? { runWorkerFirst: ["/*"], ratelimits: [], crons: [], varNames: [] } : __SKYLEARN_WRANGLER__
}

export interface ServerConfig {
  port: number
  host: string
  databasePath: string
  staticDir: string
  /** A header that carries the client's address from a trusted reverse proxy, or null: the socket's. */
  clientIpHeader: string | null
  /**
   * Tests only (SKYLEARN_TEST_SCHEDULED=true): GET /cdn-cgi/local/scheduled?cron=…&time=… runs the
   * cron at once, as workerd's local endpoint does. Anyone could trigger it, so never in production.
   */
  scheduledEndpoint: boolean
  /** The Worker's env without bindings: every environment variable as a string. */
  env: Record<string, string>
  errors: string[]
  warnings: string[]
}

/** Variables of the server itself, not handed to the app. */
const SERVER_VARIABLES = new Set(["PORT", "HOST", "DATABASE_PATH", "STATIC_DIR", "CLIENT_IP_HEADER", "SKYLEARN_TEST_SCHEDULED"])

export function readServerConfig(environment: Record<string, string | undefined>, serverDir: string, varNames = wranglerFacts().varNames): ServerConfig {
  const errors: string[] = []
  const warnings: string[] = []
  // wrangler.jsonc's values belong to skylearn.app; here an unset variable is empty.
  const env: Record<string, string> = Object.fromEntries(varNames.map((name) => [name, ""]))
  for (const [name, value] of Object.entries(environment)) {
    if (value !== undefined && !SERVER_VARIABLES.has(name)) env[name] = value
  }

  const appUrl = env.APP_URL?.trim()
  if (!appUrl) errors.push("APP_URL is not set: the address the instance is reached at, e.g. https://learn.example.com")
  else {
    try {
      new URL(appUrl)
    } catch {
      errors.push(`APP_URL is not a URL: ${appUrl}`)
    }
  }
  if (!env.BETTER_AUTH_SECRET || env.BETTER_AUTH_SECRET.length < 32) {
    errors.push("BETTER_AUTH_SECRET must be set to a random string of at least 32 characters (openssl rand -base64 32)")
  }
  const mail = env.MAIL_PROVIDER?.trim().toLowerCase()
  if (!mail) {
    // Cloudflare Email Service, the Worker's default, does not exist here.
    env.MAIL_PROVIDER = "none"
    warnings.push("MAIL_PROVIDER is not set: sending no mail, new accounts start without confirming their email (docs: self-hosting/mail)")
  } else if (mail === "cloudflare") {
    errors.push('MAIL_PROVIDER "cloudflare" only works on Cloudflare Workers; use "smtp", "resend", "postmark", "brevo" or "none"')
  }

  const port = Number(environment.PORT ?? 3000)
  if (!Number.isInteger(port) || port <= 0 || port > 65535) errors.push(`PORT is not a port number: ${environment.PORT}`)

  const header = environment.CLIENT_IP_HEADER?.trim().toLowerCase() || null
  return {
    port,
    host: environment.HOST?.trim() || "0.0.0.0",
    databasePath: path.resolve(environment.DATABASE_PATH?.trim() || "data/skylearn.db"),
    staticDir: path.resolve(environment.STATIC_DIR?.trim() || path.join(serverDir, "..", "client")),
    clientIpHeader: header,
    scheduledEndpoint: environment.SKYLEARN_TEST_SCHEDULED === "true",
    env,
    errors,
    warnings,
  }
}

/**
 * The client's address: from the trusted proxy's header if configured (the last entry of a list,
 * the one that proxy added), else the socket's.
 */
export function clientIp(request: Request, socketAddress: string | undefined, header: string | null): string | undefined {
  if (header) {
    const value = request.headers.get(header)
    const last = value?.split(",").pop()?.trim()
    if (last) return last
  }
  return socketAddress
}

/** "*\/N * * * *" (every N minutes), the one cron form wrangler.jsonc uses. */
export function cronIntervalMinutes(cron: string): number {
  const match = /^\*\/(\d+) \* \* \* \*$/.exec(cron.trim())
  const minutes = match ? Number(match[1]) : NaN
  if (!Number.isInteger(minutes) || minutes <= 0 || 60 % minutes !== 0) throw new Error(`Unsupported cron for the Node server: ${cron}`)
  return minutes
}

const COMPRESSIBLE = /^(text\/|application\/(json|javascript|manifest\+json|xml)|image\/svg\+xml)/

/** gzip for text answers the client accepts, as Cloudflare compresses at its edge. */
export function compress(request: Request, response: Response): Response {
  const type = response.headers.get("Content-Type") ?? ""
  const length = Number(response.headers.get("Content-Length") ?? Infinity)
  if (
    !response.body ||
    response.headers.has("Content-Encoding") ||
    !COMPRESSIBLE.test(type) ||
    length < 1024 ||
    !/\bgzip\b/.test(request.headers.get("Accept-Encoding") ?? "")
  ) {
    return response
  }
  const headers = new Headers(response.headers)
  headers.delete("Content-Length")
  headers.set("Content-Encoding", "gzip")
  headers.append("Vary", "Accept-Encoding")
  return new Response(response.body.pipeThrough(new CompressionStream("gzip")), { status: response.status, statusText: response.statusText, headers })
}

interface PlatformDeps {
  config: ServerConfig
  db: NodeD1Database
  worker: ExportedHandler<Env>
}

/**
 * The largest request body the server reads. Cloudflare caps bodies before the Worker runs and
 * gives every request its own memory; one Node process has neither, so a body is read here, up to
 * this size, before anything parses it. The app's own limits are far below (256 KiB at most).
 */
export const MAX_REQUEST_BYTES = 1024 * 1024

/** The request's body if it stays within `max` bytes, else null; stops reading as soon as it is over. */
export async function readBoundedBody(request: Request, max: number): Promise<Uint8Array | null> {
  if (Number(request.headers.get("content-length") ?? 0) > max) return null
  if (!request.body) return new Uint8Array()
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > max) {
      await reader.cancel().catch(() => undefined)
      return null
    }
    chunks.push(value)
  }
  const body = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    body.set(chunk, offset)
    offset += chunk.byteLength
  }
  return body
}

export function createPlatform({ config, db, worker }: PlatformDeps) {
  const facts = wranglerFacts()
  const assets = new StaticAssets(config.staticDir, { plainHttp: config.env.APP_URL?.trim().toLowerCase().startsWith("http:") })
  const limiters = Object.fromEntries(
    facts.ratelimits.map(({ name, simple }) => [name, asRateLimit(new MemoryRateLimiter({ limit: simple.limit, period: simple.period }))]),
  )
  const env = { ...config.env, ...limiters, DB: asD1(db), ASSETS: asFetcher(assets) } as unknown as Env
  const staticOnly = facts.runWorkerFirst.filter((pattern) => pattern.startsWith("!")).map((pattern) => pattern.slice(1))

  const pending = new Set<Promise<unknown>>()
  const context = (): ExecutionContext =>
    ({
      waitUntil(promise: Promise<unknown>) {
        const tracked = Promise.resolve(promise)
          .catch((error) => console.error("Background task failed:", error))
          .finally(() => pending.delete(tracked))
        pending.add(tracked)
      },
      passThroughOnException() {},
      props: {},
    }) as unknown as ExecutionContext

  async function fetch(incoming: Request, socketAddress: string | undefined): Promise<Response> {
    // The Worker reads the client's address from cf-connecting-ip: set it here, never trust the
    // client's own.
    const headers = new Headers(incoming.headers)
    headers.delete("cf-connecting-ip")
    const ip = clientIp(incoming, socketAddress, config.clientIpHeader)
    if (ip) headers.set("cf-connecting-ip", ip.replace(/^::ffff:(?=\d+\.)/, ""))
    let body: Uint8Array | undefined
    if (incoming.body) {
      const bounded = await readBoundedBody(incoming, MAX_REQUEST_BYTES).catch(() => null)
      if (!bounded) return new Response("Payload Too Large", { status: 413, headers: { connection: "close" } })
      body = bounded
    }
    const request = new Request(incoming, { headers, ...(body ? { body } : {}) })

    const url = new URL(request.url)
    const { pathname } = url
    if (config.scheduledEndpoint && pathname === "/cdn-cgi/local/scheduled") {
      const time = Number(url.searchParams.get("time") ?? Date.now())
      await runScheduled(url.searchParams.get("cron") ?? facts.crons[0] ?? "", time)
      return new Response("ok")
    }
    try {
      const response = staticOnly.some((pattern) => matches(pattern, pathname))
        ? await assets.fetch(request)
        : await worker.fetch!(request as Request<unknown, IncomingRequestCfProperties>, env, context())
      return compress(request, response)
    } catch (error) {
      console.error("Request failed:", error)
      return new Response("Internal Server Error", { status: 500 })
    }
  }

  async function runScheduled(cron: string, scheduledTime: number) {
    if (!worker.scheduled) return
    const ctx = context()
    await worker.scheduled({ scheduledTime, cron, noRetry() {} } as ScheduledController, env, ctx)
  }

  let timer: ReturnType<typeof setTimeout> | null = null
  let running: Promise<unknown> | null = null
  function startScheduler(now = Date.now) {
    const cron = facts.crons[0]
    if (!cron || !worker.scheduled) return
    const intervalMs = cronIntervalMinutes(cron) * 60_000
    const next = () => {
      const at = Math.ceil((now() + 1) / intervalMs) * intervalMs
      timer = setTimeout(() => {
        if (!running) {
          running = runScheduled(cron, at)
            .catch((error) => console.error("Scheduled run failed:", error))
            .finally(() => (running = null))
        }
        next()
      }, at - now())
      timer.unref?.()
    }
    next()
  }

  function stopScheduler() {
    if (timer) clearTimeout(timer)
    timer = null
  }

  /** Waits for background work (mails, clean-ups) to finish, at most `timeoutMs`. */
  async function drain(timeoutMs: number) {
    await Promise.race([Promise.allSettled([...pending]), new Promise((resolve) => setTimeout(resolve, timeoutMs).unref?.())])
  }

  return { env, fetch, startScheduler, stopScheduler, drain }
}
