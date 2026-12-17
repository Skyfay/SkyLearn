import { Hono } from "hono"
import { secureHeaders } from "hono/secure-headers"
import { admin } from "./admin/routes"
import { createAuth, turnstileEnabled, type Auth } from "./auth"
import { readOidcProviders } from "./auth/oidc"
import { proxyImage } from "./html"
import { registrationOpen } from "./db/accounts"
import { createPrisma, type PrismaClient } from "./db/client"
import { legal } from "./legal"
import { learning } from "./learning/routes"
import { limiterKey } from "./limiter-key"
import { emailCodesEnabled, type MailEnv } from "./mail/config"
import { notifications } from "./notifications/routes"
import { profile } from "./profile/routes"

export type AppEnv = {
  Bindings: Env
  /** background: work that runs after the response (mails, notifications); Prisma stays connected until it is done. */
  Variables: { prisma: PrismaClient; auth: Auth; background: (promise: Promise<unknown>) => void }
}

export const app = new Hono<AppEnv>().basePath("/api")

// API responses are never framed, cached or sniffed; the SPA's own headers come from public/_headers.
app.use(
  "*",
  secureHeaders({
    contentSecurityPolicy: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
    strictTransportSecurity: "max-age=63072000; includeSubDomains; preload",
    xFrameOptions: "DENY",
    referrerPolicy: "strict-origin-when-cross-origin",
    crossOriginResourcePolicy: "same-origin",
  }),
)
app.use("*", async (c, next) => {
  await next()
  if (!c.res.headers.has("Cache-Control")) c.res.headers.set("Cache-Control", "no-store")
})

// SkyLearn's own API changes state only through JSON requests. An HTML form, also one on a
// same-site page that still gets the SameSite=Lax session cookie, cannot send application/json
// without a CORS preflight, which this API never answers. Checked here for every route instead of
// per handler, so a handler without a body is covered too. Better Auth checks the Origin of its
// own endpoints under /api/auth.
app.use("*", async (c, next) => {
  const method = c.req.method
  if (method === "GET" || method === "HEAD" || method === "OPTIONS" || c.req.path.startsWith("/api/auth/")) return next()
  if (!c.req.header("content-type")?.toLowerCase().startsWith("application/json")) {
    return c.json({ code: "UNSUPPORTED_MEDIA_TYPE" }, 415)
  }
  await next()
})

// Coarse per-IP limits (Workers Rate Limiting): all API calls, and stricter for auth POSTs.
app.use("*", async (c, next) => {
  const ip = limiterKey(c.req.header("cf-connecting-ip"))
  const checks = [c.env.API_LIMITER.limit({ key: ip })]
  if (c.req.method === "POST" && c.req.path.startsWith("/api/auth/")) checks.push(c.env.AUTH_LIMITER.limit({ key: ip }))
  const results = await Promise.all(checks)
  if (results.some((r) => !r.success)) {
    return c.json({ code: "TOO_MANY_REQUESTS", message: "Too many requests" }, 429, { "Retry-After": "60" })
  }
  await next()
})

// Per-request Prisma client and Better Auth instance. Work Better Auth runs after the response
// (mails) is collected, and the client disconnects only once that is done.
app.use("*", async (c, next) => {
  const prisma = createPrisma(c.env)
  const pending: Promise<unknown>[] = []
  const background = (promise: Promise<unknown>) => {
    const tracked = promise.catch((error) => console.error("Background task failed:", error))
    pending.push(tracked)
    c.executionCtx.waitUntil(tracked)
  }
  c.set("prisma", prisma)
  c.set("background", background)
  c.set("auth", createAuth({ env: c.env, prisma, background, request: c.req.raw }))
  try {
    await next()
  } finally {
    c.executionCtx.waitUntil(Promise.allSettled(pending).then(() => prisma.$disconnect()))
  }
})

app.on(["GET", "POST"], "/auth/*", async (c) => {
  // Runs to the end even when the client disconnects: some requests clean up after their own
  // write (auth epoch, see auth.ts), and a dropped connection must not skip that.
  const handled = c.var.auth.handler(c.req.raw)
  c.executionCtx.waitUntil(handled.catch(() => undefined))
  return hideAccountExistence(await handled)
})

/**
 * A failed provider callback says "account_not_linked" when some account has the email the
 * provider sent and "signup_disabled" when none has. Providers may hand out emails nobody
 * confirmed, so both become one code, or the redirect would tell which addresses are registered.
 */
function hideAccountExistence(response: Response): Response {
  const location = response.headers.get("Location")
  if (!location || response.status < 300 || response.status >= 400) return response
  const url = new URL(location, "http://placeholder")
  const error = url.searchParams.get("error")
  if (error !== "account_not_linked" && error !== "signup_disabled") return response
  url.searchParams.set("error", "provider_not_linked")
  url.searchParams.delete("error_description")
  const headers = new Headers(response.headers)
  headers.set("Location", location.startsWith("/") ? url.pathname + url.search + url.hash : url.toString())
  return new Response(response.body, { status: response.status, headers })
}

// Public settings the SPA needs before sign-in.
app.get("/config", async (c) =>
  c.json(
    {
      turnstileSiteKey: (turnstileEnabled(c.env) && c.env.TURNSTILE_SITE_KEY) || null,
      registrationOpen: await registrationOpen(c.env),
      // false: registration asks for no code (MAIL_PROVIDER none), see /account/register.
      emailCodes: emailCodesEnabled(c.env as unknown as MailEnv),
    },
    200,
    {
    "Cache-Control": "public, max-age=60",
  }),
)

// A provider's icon from another origin, served from this one (img-src allows only 'self').
app.get("/oidc/:id/icon", (c) => {
  const icon = readOidcProviders(c.env).find((provider) => provider.id === c.req.param("id"))?.icon
  if (!icon || icon.startsWith("/")) return c.json({ error: "not_found" }, 404)
  return proxyImage(icon)
})

app.route("/", learning)
app.route("/admin", admin)
app.route("/notifications", notifications)
app.route("/legal", legal)
app.route("/", profile)

app.get("/health", (c) => c.json({ ok: true }))

app.notFound((c) => c.json({ error: "not_found" }, 404))

