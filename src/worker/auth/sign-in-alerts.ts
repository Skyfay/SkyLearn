import type { BetterAuthPlugin } from "better-auth"
import { createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api"
import type { PrismaClient } from "../db/client"
import { countKnownDevices, findAlertRecipient, rememberDevice, touchKnownDevice } from "../db/devices"
import { hitThrottle } from "../db/throttle"
import { requestLocale } from "../i18n"
import { mailContext } from "../mail/context"
import { sendMail } from "../mail/send-mail"
import { newSignInMail, type SignInMethod } from "../mail/templates"
import { isLocale, type Locale } from "../../client/paraglide/runtime.js"
import { sha256Hex } from "./recovery-codes"

// The new-device mail. Every browser gets a random device cookie the first time an account signs in
// with it; the account remembers the cookie's hash (known_device). A full sign-in (not a restricted
// setup or recovery session) from a browser the account does not know mails its owner, unless the
// account knows no browser at all yet: that is its first sign-in since this feature exists, and
// finishing the setup (also after a recovery) remembers the browser quietly. Nothing is sent without
// mail (MAIL_PROVIDER none); the browser is remembered all the same.
//
// Registered after the two-factor plugin: its hook drops the session of a password sign-in that
// still needs the second factor, so this one only sees sessions that really exist.

/** Sign-ins that create a full session, and how each one proves who signs in. */
const SIGN_IN_PATHS: Record<string, SignInMethod["kind"]> = {
  "/sign-in/email": "password",
  "/two-factor/verify-totp": "totp",
  "/two-factor/verify-backup-code": "backup",
  "/passkey/verify-authentication": "passkey",
  "/callback/:id": "provider",
}
const FINISH_SETUP_PATH = "/account/finish-setup"

/** A browser keeps its device cookie for 400 days, the most browsers allow. */
const DEVICE_COOKIE_MAX_AGE = 400 * 24 * 60 * 60

/** At most this many new-device mails per account and hour; more sign-ins in that hour stay quiet. */
const ALERTS_PER_HOUR = 10

export function deviceCookieName(secure: boolean): string {
  return secure ? "__Host-skylearn-device" : "skylearn-device"
}

/** The browser's device token from its cookie value, or null if it has none or a malformed one. */
export function readDeviceToken(value: string | null | undefined): string | null {
  return value && /^[A-Za-z0-9_-]{32,64}$/.test(value) ? value : null
}

export interface SignInAlertsDeps {
  env: Env
  prisma: PrismaClient
  db: D1Database
  background: (promise: Promise<unknown>) => void
  /** The instance's OpenID Connect providers, for the name of the sign-in method. */
  oidcProviders: { id: string; name: string }[]
  /** False without mail (MAIL_PROVIDER none). */
  mailEnabled: boolean
  secure: boolean
}

export function signInAlerts(deps: SignInAlertsDeps) {
  const cookie = deviceCookieName(deps.secure)
  return {
    id: "skylearn-sign-in-alerts",
    hooks: {
      after: [
        {
          matcher: (ctx) => !!ctx.path && (ctx.path in SIGN_IN_PATHS || ctx.path === FINISH_SETUP_PATH),
          handler: createAuthMiddleware(async (ctx) => {
            if (!ctx.request) return
            const path = ctx.path ?? ""
            let userId: string
            let alert = false
            if (path === FINISH_SETUP_PATH) {
              if (isAPIError(ctx.context.returned)) return
              const current = ctx.context.session ?? (await getSessionFromCtx(ctx).catch(() => null))
              if (!current) return
              userId = current.user.id
            } else {
              // A provider sign-in answers with a redirect, so success is the new session, not the answer.
              const created = ctx.context.newSession
              if (!created) return
              if ((created.session as { restriction?: string | null }).restriction) return
              userId = created.user.id
              alert = true
            }

            const userAgent = ctx.request.headers.get("user-agent")
            const token = readDeviceToken(ctx.getCookie(cookie)) ?? randomToken()
            const tokenHash = await sha256Hex(token)
            // The cookie is set again on every sign-in, so it lives 400 days from the last one.
            ctx.setCookie(cookie, token, { httpOnly: true, secure: deps.secure, sameSite: "lax", path: "/", maxAge: DEVICE_COOKIE_MAX_AGE })
            if (await touchKnownDevice(deps.db, userId, tokenHash)) return
            const firstDevice = (await countKnownDevices(deps.db, userId)) === 0
            await rememberDevice(deps.db, userId, tokenHash, userAgent)
            if (!alert || firstDevice || !deps.mailEnabled) return

            const limit = await hitThrottle(deps.prisma, `sign-in-alert:${userId}`, ALERTS_PER_HOUR, 3600)
            if (!limit.allowed) return
            const kind = SIGN_IN_PATHS[path]
            const providerId = typeof ctx.params?.id === "string" ? ctx.params.id : ""
            const method: SignInMethod =
              kind === "provider" ? { kind, name: deps.oidcProviders.find((p) => p.id === providerId)?.name ?? providerId } : { kind }
            const request = ctx.request
            deps.background(
              sendAlert(deps, userId, {
                method,
                userAgent,
                ip: request.headers.get("cf-connecting-ip"),
                request,
              }).catch((error) => console.error("New-device mail failed:", error)),
            )
          }),
        },
      ],
    },
  } satisfies BetterAuthPlugin
}

async function sendAlert(
  deps: SignInAlertsDeps,
  userId: string,
  sign: { method: SignInMethod; userAgent: string | null; ip: string | null; request: Request },
): Promise<void> {
  const recipient = await findAlertRecipient(deps.db, userId)
  if (!recipient) return
  const preferred = recipient.locale ?? recipient.notify_locale
  const locale: Locale = preferred && isLocale(preferred) ? preferred : requestLocale(sign.request)
  const ctx = await mailContext(deps.env, deps.prisma, locale)
  const mail = newSignInMail(
    recipient.email,
    {
      name: recipient.username ?? recipient.email.split("@")[0],
      userAgent: sign.userAgent,
      ip: sign.ip,
      location: locationOf(sign.request, locale),
      time: new Date(),
      timeZone: recipient.timezone,
      method: sign.method,
    },
    ctx,
  )
  await sendMail(deps.env, mail)
}

/**
 * "Zurich, Schweiz" from what Cloudflare knows about the client's IP (request.cf). The Node server
 * of the Docker image has no such data, so the mail leaves the location out there.
 */
export function locationOf(request: Request, locale: string): string | null {
  const cf = (request as Request & { cf?: { city?: unknown; country?: unknown } }).cf
  const city = typeof cf?.city === "string" && cf.city.trim() ? cf.city.trim() : null
  const code = typeof cf?.country === "string" && /^[A-Z]{2}$/.test(cf.country) && cf.country !== "XX" && cf.country !== "T1" ? cf.country : null
  let country: string | null = code
  if (code) {
    try {
      country = new Intl.DisplayNames([locale === "de" ? "de-CH" : locale], { type: "region" }).of(code) ?? code
    } catch {
      country = code
    }
  }
  const parts = [city, country].filter(Boolean)
  return parts.length ? parts.join(", ") : null
}

function randomToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
}
