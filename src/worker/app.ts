import { Hono } from "hono"
import { secureHeaders } from "hono/secure-headers"
import { admin } from "./admin/routes"
import { createAuth, turnstileEnabled, type Auth } from "./auth"
import { readOidcProviders } from "./auth/oidc"
import { hideAccountExistence } from "./auth/hide-account-existence"
import { readBoundedBody } from "./body"
import { proxyImage } from "./html"
import { registrationOpen } from "./db/accounts"
import { createPrisma, type PrismaClient } from "./db/client"
import { legal } from "./legal"
import { learning } from "./learning/routes"
import { limiterKey } from "./limiter-key"
import { emailCodesEnabled, type MailEnv } from "./mail/config"
import { notifications } from "./notifications/routes"
import { previewLoginEnabled } from "./preview/flag"
import { profile } from "./profile/routes"

/** The largest body of a request to /api/auth/* (passkey responses, the biggest, are a few KiB). */
const AUTH_MAX_BODY_BYTES = 64 * 1024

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
  // Better Auth parses the body before any of its checks run (also before the endpoint allowlist),
  // so it gets the body only once it is known to be small.
  let request = c.req.raw
  if (request.method === "POST") {
    const body = await readBoundedBody(request, AUTH_MAX_BODY_BYTES).catch(() => null)
    if (!body) return c.json({ code: "TOO_LARGE", message: "Request body too large" }, 413)
    request = new Request(request, { body })
  }
  // Runs to the end even when the client disconnects: some requests clean up after their own
  // write (auth epoch, see auth.ts), and a dropped connection must not skip that.
  const handled = c.var.auth.handler(request)
  c.executionCtx.waitUntil(handled.catch(() => undefined))
  return hideAccountExistence(await handled)
})

// Public settings the SPA needs before sign-in.
app.get("/config", async (c) =>
  c.json(
    {
      turnstileSiteKey: (turnstileEnabled(c.env) && c.env.TURNSTILE_SITE_KEY) || null,
      registrationOpen: await registrationOpen(c.env),
      // false: registration asks for no code (MAIL_PROVIDER none), see /account/register.
      emailCodes: emailCodesEnabled(c.env as unknown as MailEnv),
      // A pull request preview: the sign-in page offers the test account (preview/flag.ts).
      previewLogin: previewLoginEnabled(c.env),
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

