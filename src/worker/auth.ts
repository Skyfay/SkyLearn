import { betterAuth, type BetterAuthOptions } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api"
import { admin, captcha, emailOTP, genericOAuth, twoFactor } from "better-auth/plugins"
import { passkey } from "@better-auth/passkey"
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@shared/password"
import {
  findAccountProvider,
  findSessionState,
  findSignInMethods,
  findUserByEmail,
  forgetTrustedDevices,
  resetUnfinishedAccount,
  switchToPasskey,
  touchLastLogin,
} from "./db/accounts"
import type { PrismaClient } from "./db/client"
import { clearThrottle, hitThrottle } from "./db/throttle"
import { requestLocale } from "./i18n"
import { limiterKey } from "./limiter-key"
import { accountExistsMail, registrationCodeMail } from "./mail/templates"
import { sendMail } from "./mail/send-mail"
import { checkEndpoint, isRestricted, SKYAUTH_PROVIDER_ID, type PolicySession } from "./auth/policy"
import { isPwnedPassword } from "./auth/pwned"
import { sha256Hex } from "./auth/recovery-codes"
import { skylearnAccount } from "./auth/skylearn-plugin"

// Better Auth, built per request because D1 is only reachable through the request's env.
//
// Sign-in methods: SkyAuth (Pocket ID, OIDC + PKCE), passkey, or email + password with optional
// TOTP. New accounts confirm their email with a 6-digit code first, then choose a username and a
// passkey or password; until then the session is restricted to setup. The email code never signs
// in a finished account. Every endpoint passes the allowlist in auth/policy.ts.

/** Per-address limits for registration codes and failed password sign-ins. */
const LIMITS = {
  codeCooldown: { attempts: 1, windowSeconds: 60 },
  codesPerHour: { attempts: 3, windowSeconds: 3600 },
  // Password guesses: few per address from one client, more per address from all clients
  // together. The second limit can lock a password out for an hour; passkeys, SkyAuth and the
  // recovery codes still work then.
  passwordPerClient: { attempts: 5, windowSeconds: 900 },
  passwordPerAddress: { attempts: 30, windowSeconds: 3600 },
}

/** Endpoints that need Turnstile (header x-captcha-response). */
export const CAPTCHA_ENDPOINTS = ["/email-otp/send-verification-otp", "/sign-in/email", "/account/recover"]

const OAUTH_PATH = new RegExp(`^/api/auth/(sign-in/social|link-social|callback/${SKYAUTH_PROVIDER_ID})$`)

export interface AuthDeps {
  env: Env
  prisma: PrismaClient
  /** Runs work after the response (mails); the caller keeps the request alive for it. */
  background: (promise: Promise<unknown>) => void
  /** The incoming request; decides whether the SkyAuth provider is loaded (see below). */
  request?: Request
}

export function skyAuthEnabled(env: Env): boolean {
  return !!(env.SKYAUTH_ISSUER && env.SKYAUTH_CLIENT_ID && env.SKYAUTH_CLIENT_SECRET)
}

/** Hosts where Cloudflare's Turnstile test keys are accepted. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

export function createAuth({ env, prisma, background, request }: AuthDeps) {
  const adminUserIds = env.ADMIN_USER_IDS.split(",").map((id) => id.trim()).filter(Boolean)
  const appUrl = new URL(env.APP_URL)
  const isLocal = LOCAL_HOSTS.has(appUrl.hostname)
  // Session cookies, recovery-code HMACs and trusted-device tokens all hang on this secret.
  const secret = env.BETTER_AUTH_SECRET ?? ""
  if (secret.length < 32 || (!isLocal && /change|example|placeholder/i.test(secret))) {
    throw new Error("BETTER_AUTH_SECRET is missing or too weak (at least 32 random characters)")
  }
  const isTestTurnstile = isLocal && /^[123]x0{20,}/.test(env.TURNSTILE_SECRET_KEY ?? "")
  // The SkyAuth plugin fetches Pocket ID's discovery document when Better Auth starts. Auth is
  // built per request, so it is only loaded where OAuth happens instead of on every API call.
  const withSkyAuth = skyAuthEnabled(env) && (!request || OAUTH_PATH.test(new URL(request.url).pathname))
  const skyAuth = genericOAuth({
    config: [
      {
        providerId: SKYAUTH_PROVIDER_ID,
        name: "SkyAuth",
        discoveryUrl: `${env.SKYAUTH_ISSUER.replace(/\/$/, "")}/.well-known/openid-configuration`,
        clientId: env.SKYAUTH_CLIENT_ID,
        clientSecret: env.SKYAUTH_CLIENT_SECRET,
        scopes: ["openid", "email", "profile"],
        pkce: true,
        requireIdTokenVerification: true,
        // Pocket ID lets users change their email without confirming it, so its email proves
        // nothing: SkyAuth never creates accounts, and it signs in only accounts linked to the
        // Pocket ID user id (sub) while signed in.
        disableSignUp: true,
        disableProviderLogout: true,
        // Only the email is taken over; name and picture stay out of SkyLearn.
        mapProfileToUser: () => ({ name: "", image: undefined }),
      },
    ],
  })

  const options = {
    appName: "SkyLearn",
    baseURL: env.APP_URL,
    basePath: "/api/auth",
    secret,
    trustedOrigins: [appUrl.origin],
    database: prismaAdapter(withoutInteractiveTransactions(prisma), { provider: "sqlite", transaction: false }),

    emailAndPassword: {
      enabled: true,
      // Accounts are created only through the email code (or SkyAuth), never by /sign-up/email.
      disableSignUp: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
    },

    user: {
      deleteUser: { enabled: true },
      additionalFields: {
        username: { type: "string", required: false, input: false },
        usernameChangedAt: { type: "date", required: false, input: false },
        onboardingCompleted: { type: "boolean", required: false, defaultValue: false, input: false },
        lastLoginAt: { type: "date", required: false, input: false, returned: false },
      },
    },

    session: {
      expiresIn: 60 * 60 * 24 * 7,
      updateAge: 60 * 60 * 24,
      // Freshness is enforced per endpoint by auth/policy.ts (15 minutes), not by Better Auth.
      freshAge: 0,
      additionalFields: {
        restriction: { type: "string", required: false, input: false },
      },
    },

    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        // Linking SkyAuth only on request while signed in (/link-social), never by matching emails.
        enabled: true,
        disableImplicitLinking: true,
        // Explicit linking ignores the email (allowDifferentEmails), so whether Pocket ID marks it
        // verified must not matter there. Implicit linking stays off.
        trustedProviders: [SKYAUTH_PROVIDER_ID],
        allowDifferentEmails: true,
        allowUnlinkingAll: true, // the policy hook keeps at least one sign-in method
        updateUserInfoOnLink: false,
      },
    },

    rateLimit: {
      enabled: true,
      storage: "database",
      window: 60,
      max: 60,
      customRules: {
        "/get-session": false,
        "/email-otp/send-verification-otp": { window: 600, max: 5 },
        "/sign-in/email-otp": { window: 600, max: 10 },
        "/sign-in/email": { window: 600, max: 10 },
        "/two-factor/*": { window: 600, max: 10 },
        "/passkey/verify-authentication": { window: 600, max: 20 },
        "/account/recover": { window: 3600, max: 10 },
        "/account/username-available": { window: 60, max: 30 },
      },
    },

    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
      backgroundTasks: { handler: background },
      useSecureCookies: appUrl.protocol === "https:",
    },

    onAPIError: {
      // Failed OAuth callbacks land on the sign-in page instead of Better Auth's error page.
      errorURL: `${appUrl.origin}/login`,
    },

    databaseHooks: {
      user: {
        create: {
          // Accounts are created only by the email code, which proves the address. SkyAuth sign-ups
          // are off (disableSignUp above); this refuses them a second time.
          before: async (user, ctx) => {
            if (!user.emailVerified || ctx?.path?.startsWith("/callback/")) return false
          },
        },
      },
      session: {
        create: {
          // Every new session gets its restriction from the account: setup until a username and a
          // method exist, recovery while a recovery is open, whatever the sign-in method was.
          before: async (session, ctx) => {
            const state = await findSessionState(prisma, session.userId)
            if (!state) return
            // The email code never signs in a finished account. Checked here, at the moment the
            // session would exist, so the answer is the same as for a wrong code and no race helps.
            if (ctx?.path === "/sign-in/email-otp" && state.onboardingCompleted) {
              throw new APIError("BAD_REQUEST", { message: "Invalid OTP", code: "INVALID_OTP" })
            }
            if (state.recoveryStartedAt) return { data: { ...session, restriction: "recovery" } }
            if (!state.onboardingCompleted) return { data: { ...session, restriction: "setup" } }
          },
          after: async (session) => {
            await touchLastLogin(prisma, session.userId)
          },
        },
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        // Server-side calls (auth.api.* from the Worker) have no request and are trusted.
        if (!ctx.request) return
        const current = await getSessionFromCtx(ctx).catch(() => null)
        const policySession: PolicySession | null = current
          ? { restriction: (current.session as { restriction?: string | null }).restriction, createdAt: new Date(current.session.createdAt) }
          : null
        const decision = checkEndpoint(ctx.path, ctx.body, policySession)
        if (!decision.allow) {
          throw new APIError(decision.status === 404 ? "NOT_FOUND" : decision.status === 401 ? "UNAUTHORIZED" : decision.status === 400 ? "BAD_REQUEST" : "FORBIDDEN", {
            message: decision.code.toLowerCase().replaceAll("_", " "),
            code: decision.code,
          })
        }
        const body = (ctx.body ?? {}) as Record<string, unknown>
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : ""

        switch (ctx.path) {
          case "/email-otp/send-verification-otp": {
            const subject = await sha256Hex(email)
            const cooldown = await hitThrottle(prisma, `otp-cooldown:${subject}`, LIMITS.codeCooldown.attempts, LIMITS.codeCooldown.windowSeconds)
            if (!cooldown.allowed) throw tooMany("CODE_COOLDOWN", cooldown.retryAfter)
            const hourly = await hitThrottle(prisma, `otp-hour:${subject}`, LIMITS.codesPerHour.attempts, LIMITS.codesPerHour.windowSeconds)
            if (!hourly.allowed) throw tooMany("TOO_MANY_CODES", hourly.retryAfter)
            return
          }
          case "/sign-in/email": {
            // Every attempt counts before the password is checked (so parallel guesses cannot
            // slip through); a successful sign-in clears the counter.
            const keys = await passwordThrottleKeys(email, ctx.request)
            const client = await hitThrottle(prisma, keys.client, LIMITS.passwordPerClient.attempts, LIMITS.passwordPerClient.windowSeconds)
            if (!client.allowed) throw tooMany("TOO_MANY_ATTEMPTS", client.retryAfter)
            const address = await hitThrottle(prisma, keys.address, LIMITS.passwordPerAddress.attempts, LIMITS.passwordPerAddress.windowSeconds)
            if (!address.allowed) throw tooMany("TOO_MANY_ATTEMPTS", address.retryAfter)
            return
          }
          case "/change-password": {
            const newPassword = typeof body.newPassword === "string" ? body.newPassword : ""
            if (newPassword.length >= PASSWORD_MIN_LENGTH && (await isPwnedPassword(newPassword))) {
              throw new APIError("BAD_REQUEST", { message: "This password appears in data breaches", code: "PASSWORD_COMPROMISED" })
            }
            // Every other device signs in again after a password change.
            return { context: { body: { ...body, revokeOtherSessions: true } } }
          }
          case "/passkey/verify-registration": {
            if (!current || isRestricted(policySession)) return
            // A passkey replaces the password; the client must have shown the warning first.
            const methods = await findSignInMethods(prisma, current.user.id)
            if (methods.hasPassword && body.replacePassword !== true) {
              throw new APIError("BAD_REQUEST", { message: "Confirm that the passkey replaces the password", code: "REPLACE_PASSWORD_CONFIRMATION_REQUIRED" })
            }
            return
          }
          case "/passkey/delete-passkey": {
            if (!current) return
            const m = await findSignInMethods(prisma, current.user.id)
            if (m.passkeyCount <= 1 && !m.hasPassword && !m.hasSkyAuth) {
              throw new APIError("BAD_REQUEST", { message: "This is your last way to sign in", code: "LAST_SIGN_IN_METHOD" })
            }
            return
          }
          case "/unlink-account": {
            if (!current) return
            // Only the SkyAuth link may be removed here, never the password (credential) row.
            const provider = typeof body.accountId === "string" ? await findAccountProvider(prisma, current.user.id, body.accountId) : null
            if (provider !== SKYAUTH_PROVIDER_ID) {
              throw new APIError("BAD_REQUEST", { message: "Only SkyAuth can be unlinked", code: "UNSUPPORTED_PROVIDER" })
            }
            const m = await findSignInMethods(prisma, current.user.id)
            if (m.passkeyCount === 0 && !m.hasPassword) {
              throw new APIError("BAD_REQUEST", { message: "This is your last way to sign in", code: "LAST_SIGN_IN_METHOD" })
            }
            return
          }
        }
      }),

      after: createAuthMiddleware(async (ctx) => {
        if (!ctx.request) return
        const failed = isAPIError(ctx.context.returned)
        const body = (ctx.body ?? {}) as Record<string, unknown>
        switch (ctx.path) {
          case "/sign-in/email": {
            if (failed) return
            const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : ""
            // Only the right password gets here (a two-factor step still follows if it is on).
            const keys = await passwordThrottleKeys(email, ctx.request)
            await Promise.all([clearThrottle(prisma, keys.client), clearThrottle(prisma, keys.address)])
            return
          }
          case "/sign-in/email-otp": {
            // Resuming an unfinished setup: only the address was proven, so whatever was added
            // before (by this person or by someone else who started with this address) is removed.
            const created = ctx.context.newSession
            if (failed || !created) return
            if ((created.session as { restriction?: string | null }).restriction !== "setup") return
            await resetUnfinishedAccount(env.DB, created.user.id, created.session.token)
            return
          }
          case "/change-password":
          case "/two-factor/disable": {
            if (failed) return
            const current = ctx.context.session ?? (await getSessionFromCtx(ctx).catch(() => null))
            if (current) await forgetTrustedDevices(env.DB, current.user.id)
            return
          }
          case "/passkey/verify-registration": {
            if (failed) return
            const current = ctx.context.session ?? (await getSessionFromCtx(ctx).catch(() => null))
            if (!current) return
            const restriction = (current.session as { restriction?: string | null }).restriction
            if (restriction === "recovery") return // finish-setup decides what stays
            const methods = await findSignInMethods(prisma, current.user.id)
            if (methods.hasPassword) await switchToPasskey(env.DB, current.user.id, current.session.token)
            return
          }
        }
      }),
    },

    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 3,
        storeOTP: "hashed",
        resendStrategy: "rotate",
        // Runs in the background, so both answers take the same time.
        async sendVerificationOTP({ email, otp, type }, ctx) {
          if (type !== "sign-in") return
          const mailCtx = { locale: requestLocale(ctx?.request), appUrl: appUrl.origin, support: env.MAIL_REPLY_TO }
          const existing = await findUserByEmail(prisma, email)
          const mail = existing?.onboardingCompleted ? accountExistsMail(email, mailCtx) : registrationCodeMail(email, otp, mailCtx)
          await sendMail(env, mail)
        },
      }),
      passkey({
        rpID: appUrl.hostname,
        rpName: "SkyLearn",
        origin: appUrl.origin,
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      }),
      twoFactor({ issuer: "SkyLearn" }),
      admin({
        defaultRole: "user",
        adminUserIds,
      }),
      captcha({
        provider: "cloudflare-turnstile",
        secretKey: env.TURNSTILE_SECRET_KEY,
        endpoints: CAPTCHA_ENDPOINTS,
        // Cloudflare's test keys report a placeholder hostname; real keys must match the app.
        ...(isTestTurnstile ? {} : { allowedHostnames: [appUrl.hostname] }),
      }),
      skylearnAccount({ prisma, db: env.DB, secret, skyAuthEnabled: skyAuthEnabled(env), adminUserIds }),
      ...(withSkyAuth ? [skyAuth] : []),
    ],
  } satisfies BetterAuthOptions

  return betterAuth(options)
}

// D1 has no interactive transactions, and Prisma's $transaction(fn) throws there. Without
// $transaction the adapter uses its single-statement paths: a consumed verification row is a
// conditional delete and counters use "count = count + 1", both atomic on their own.
function withoutInteractiveTransactions(prisma: PrismaClient): PrismaClient {
  return new Proxy(prisma, {
    get: (target, prop, receiver) => (prop === "$transaction" ? undefined : Reflect.get(target, prop, receiver)),
  })
}

async function passwordThrottleKeys(email: string, request: Request | undefined) {
  const address = await sha256Hex(email)
  return {
    address: `password-fail:${address}`,
    client: `password-fail:${address}:${limiterKey(request?.headers.get("cf-connecting-ip") ?? undefined)}`,
  }
}

function tooMany(code: string, retryAfter: number) {
  return new APIError("TOO_MANY_REQUESTS", { message: "Too many requests", code, retryAfter }, { "Retry-After": String(retryAfter) })
}

export type Auth = ReturnType<typeof createAuth>
