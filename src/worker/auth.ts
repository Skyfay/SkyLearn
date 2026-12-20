import { betterAuth, type BetterAuthOptions, type GenericEndpointContext } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"
import { APIError, createAuthMiddleware, getSessionFromCtx, isAPIError } from "better-auth/api"
import { admin, captcha, emailOTP, genericOAuth, twoFactor } from "better-auth/plugins"
import { passkey } from "@better-auth/passkey"
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@shared/password"
import {
  CREDENTIAL_PROVIDER,
  deleteSession,
  findAccountProvider,
  findAuthEpoch,
  findAuthEpochByEmail,
  findAuthEpochByPasskey,
  findSessionState,
  findSignInMethods,
  findUserByEmail,
  forgetTrustedDevices,
  grantAdminToFirstUser,
  registrationOpen,
  hasProviderLink,
  evictStaleWrites,
  resetUnfinishedAccount,
  switchToPasskey,
  touchLastLogin,
} from "./db/accounts"
import { isLastAdmin } from "./db/admin"
import type { PrismaClient } from "./db/client"
import { isKnownDevice } from "./db/devices"
import { clearThrottle, hitThrottle } from "./db/throttle"
import { requestLocale } from "./i18n"
import { limiterKey } from "./limiter-key"
import { accountExistsMail, registrationCodeMail } from "./mail/templates"
import { readMailConfig, type MailEnv } from "./mail/config"
import { sendMail } from "./mail/send-mail"
import { mailContext } from "./mail/context"
import { authCookieOptions } from "./auth/cookies"
import { readOidcProviders } from "./auth/oidc"
import { checkEndpoint, isRestricted, type PolicySession } from "./auth/policy"
import { isPwnedPassword } from "./auth/pwned"
import { sha256Hex } from "./auth/recovery-codes"
import { skylearnAccount } from "./auth/skylearn-plugin"
import { deviceCookieName, readDeviceToken, signInAlerts } from "./auth/sign-in-alerts"
import { instanceFromEnv } from "./html"
import { previewLoginEnabled } from "./preview/flag"
import { previewLogin } from "./preview/login"

// Better Auth, built per request because D1 is only reachable through the request's env.
//
// Sign-in methods: the instance's OpenID Connect providers (auth/oidc.ts, PKCE), passkey, or
// email + password with optional TOTP. New accounts confirm their email with a 6-digit code first
// (without mail, MAIL_PROVIDER none, /account/register skips the code), then choose a username and
// a passkey or password; until then the session is restricted to setup. Neither ever signs in a
// finished account. Every endpoint passes the allowlist in auth/policy.ts.

/** Per-address limits for registration codes and failed password sign-ins. */
const LIMITS = {
  codeCooldown: { attempts: 1, windowSeconds: 60 },
  codesPerHour: { attempts: 3, windowSeconds: 3600 },
  // Password guesses: few per address from one client, more per address from all clients
  // together. The second limit can lock a password out for an hour, but not for a browser the
  // account signed in from before (its device cookie); passkeys, linked providers and the
  // recovery codes still work then.
  passwordPerClient: { attempts: 5, windowSeconds: 900 },
  passwordPerAddress: { attempts: 30, windowSeconds: 3600 },
  // Second-factor codes per account, across all challenges (Better Auth's own lock counts per
  // challenge and can be raced).
  twoFactorPerUser: { attempts: 10, windowSeconds: 900 },
}

/** Name of Better Auth's two-factor challenge cookie (not exported by the plugin). */
const TWO_FACTOR_COOKIE_NAME = "two_factor"

/** Endpoints that need Turnstile (header x-captcha-response). */
export const CAPTCHA_ENDPOINTS = ["/email-otp/send-verification-otp", "/account/register", "/sign-in/email", "/account/recover"]

/** Paths that sign in from scratch whatever session the request carries. */
const FRESH_START_PATHS = new Set(["/sign-in/email-otp", "/account/register", "/account/recover"])

const OAUTH_PATH = /^\/api\/auth\/(sign-in\/social|link-social|callback\/[^/]+)$/

export interface AuthDeps {
  env: Env
  prisma: PrismaClient
  /** Runs work after the response (mails); the caller keeps the request alive for it. */
  background: (promise: Promise<unknown>) => void
  /** The incoming request; decides whether the OpenID Connect providers are loaded (see below). */
  request?: Request
}

/**
 * Turnstile is off unless TURNSTILE_ENABLED is "true", so an instance without a Cloudflare widget
 * (a test instance, a self-hosted one) works without it. Once enabled, both keys are required.
 */
export function turnstileEnabled(env: Env): boolean {
  return env.TURNSTILE_ENABLED === "true"
}

/** Hosts where Cloudflare's Turnstile test keys are accepted. */
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

export function createAuth({ env, prisma, background, request }: AuthDeps) {
  const adminUserIds = env.ADMIN_USER_IDS.split(",").map((id) => id.trim()).filter(Boolean)
  const appUrl = new URL(env.APP_URL)
  const secureCookies = appUrl.protocol === "https:"
  const instance = instanceFromEnv(env)
  const isLocal = LOCAL_HOSTS.has(appUrl.hostname)
  // Session cookies, recovery-code HMACs and trusted-device tokens all hang on this secret.
  const secret = env.BETTER_AUTH_SECRET ?? ""
  if (secret.length < 32 || (!isLocal && /change|example|placeholder/i.test(secret))) {
    throw new Error("BETTER_AUTH_SECRET is missing or too weak (at least 32 random characters)")
  }
  const withTurnstile = turnstileEnabled(env)
  if (withTurnstile && !(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY)) {
    throw new Error("TURNSTILE_ENABLED is true, but TURNSTILE_SITE_KEY or TURNSTILE_SECRET_KEY is missing")
  }
  const isTestTurnstile = isLocal && /^[123]x0{20,}/.test(env.TURNSTILE_SECRET_KEY ?? "")
  // Checked here like the secrets above, so a broken mail setup fails loudly instead of losing codes.
  const emailCodes = readMailConfig(env as unknown as MailEnv).provider !== "none"
  // Pull request previews only (preview/flag.ts).
  const withPreviewLogin = previewLoginEnabled(env)
  // The auth epoch of the account a request acts for, read before any credential is checked.
  // Recovery and an email-code resume raise the epoch while they remove every sign-in method; a
  // session or method that this request creates under an older epoch is removed again, so a
  // request that was already running cannot carry the old holder's access past that moment.
  const requestStartedAt = new Date()
  let pinned: { userId: string; authEpoch: number } | null = null
  const epochChanged = async (userId: string, authEpoch: number) => (await findAuthEpoch(prisma, userId)) !== authEpoch

  const oidcProviders = readOidcProviders(env)
  const oidcIds = oidcProviders.map((provider) => provider.id)
  /** Linked providers that can still sign in (a link to a provider the operator removed cannot). */
  const usableLinks = (linked: string[]) => linked.filter((id) => oidcIds.includes(id))
  // The OAuth plugin fetches each provider's discovery document when Better Auth starts. Auth is
  // built per request, so it is only loaded where OAuth happens instead of on every API call.
  const withOidc = oidcProviders.length > 0 && (!request || OAUTH_PATH.test(new URL(request.url).pathname))
  const oidc = genericOAuth({
    config: oidcProviders.map((provider) => ({
      providerId: provider.id,
      name: provider.name,
      discoveryUrl: provider.discoveryUrl,
      clientId: provider.clientId,
      clientSecret: provider.clientSecret,
      scopes: provider.scopes,
      pkce: true,
      requireIdTokenVerification: true,
      // Not every provider confirms an email before it hands it out (Pocket ID lets users change
      // it freely), so a provider's email proves nothing: providers never create accounts, and
      // they sign in only accounts linked to the provider's user id (sub) while signed in.
      disableSignUp: true,
      disableProviderLogout: true,
      // Only the email is taken over; name and picture stay out of the app.
      mapProfileToUser: () => ({ name: "", image: undefined }),
    })),
  })

  const options = {
    appName: instance.name,
    baseURL: env.APP_URL,
    basePath: "/api/auth",
    secret,
    trustedOrigins: [appUrl.origin],
    database: prismaAdapter(withoutInteractiveTransactions(prisma), { provider: "sqlite", transaction: false }),

    emailAndPassword: {
      enabled: true,
      // Accounts are created only through the email code, never by /sign-up/email.
      disableSignUp: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      revokeSessionsOnPasswordReset: true,
    },

    user: {
      deleteUser: {
        enabled: true,
        // The last admin hands the role to someone else first, so the instance keeps an admin.
        beforeDelete: async (user) => {
          if (await isLastAdmin(prisma, user.id)) {
            throw APIError.from("BAD_REQUEST", { message: "The last admin cannot delete the account", code: "LAST_ADMIN" })
          }
        },
      },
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
        authEpoch: { type: "number", required: false, input: false },
      },
    },

    account: {
      encryptOAuthTokens: true,
      accountLinking: {
        // Linking a provider only on request while signed in (/link-social), never by matching emails.
        enabled: true,
        disableImplicitLinking: true,
        // Explicit linking ignores the email (allowDifferentEmails), so whether the provider marks
        // it verified must not matter there. Implicit linking stays off.
        trustedProviders: oidcIds,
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
        "/account/register": { window: 600, max: 5 },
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
      ...authCookieOptions(appUrl),
    },

    onAPIError: {
      // Failed OAuth callbacks land on the sign-in page instead of Better Auth's error page.
      errorURL: `${appUrl.origin}/login`,
    },

    databaseHooks: {
      user: {
        create: {
          // Accounts are created only by the email code, which proves the address, or without mail by
          // /account/register. Provider sign-ups are off (disableSignUp above); this refuses them a
          // second time.
          before: async (user, ctx) => {
            if (!user.emailVerified || ctx?.path?.startsWith("/callback/")) return false
            // A code sent before the registration was closed must not open it again.
            if (!(await registrationOpen(env))) return false
          },
          // On a fresh instance (also a self-hosted one) the first account is the owner's.
          after: async (user) => {
            await grantAdminToFirstUser(env.DB, user.id)
          },
        },
      },
      account: {
        create: {
          // A provider link from the callback belongs to the signed-in session that started it. The
          // epoch is pinned from that session, so the link must come with it (Better Auth itself
          // only needs the OAuth state).
          before: async (account, ctx) => {
            if (!ctx?.path?.startsWith("/callback/")) return
            if (pinned?.userId !== account.userId) return false
          },
          after: async (_account, ctx) => {
            if (!ctx?.path?.startsWith("/callback/") || !pinned) return
            if (await epochChanged(pinned.userId, pinned.authEpoch)) {
              await evictStaleWrites(prisma, env.DB, pinned.userId, requestStartedAt)
              throw credentialsChanged()
            }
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
            // The admin plugin checks the ban too, but in an earlier read. Checking it in the same
            // read as the epoch closes the gap: a ban that commits after this read raises the
            // epoch, and the after hook removes the session again.
            if (state.banned && (!state.banExpires || state.banExpires.getTime() > Date.now())) {
              throw new APIError("FORBIDDEN", { message: "You have been banned from this application.", code: "BANNED_USER" })
            }
            // The email code never signs in a finished account. Checked here, at the moment the
            // session would exist, so the answer is the same as for a wrong code and no race helps.
            if ((ctx?.path === "/sign-in/email-otp" || ctx?.path === "/account/register") && state.onboardingCompleted) {
              throw new APIError("BAD_REQUEST", { message: "Invalid OTP", code: "INVALID_OTP" })
            }
            // A pin for another account means the credential that was checked no longer belongs to
            // the account signing in (it moved while the request ran). Only a provider sign-in may
            // carry the session of another account; its link is checked again after the insert.
            if (pinned && pinned.userId !== session.userId && !ctx?.path?.startsWith("/callback/")) throw credentialsChanged()
            const pin = pinned?.userId === session.userId ? pinned : null
            if (pin && pin.authEpoch !== state.authEpoch) throw credentialsChanged()
            const authEpoch = pin?.authEpoch ?? state.authEpoch
            const restriction = state.recoveryStartedAt ? "recovery" : !state.onboardingCompleted ? "setup" : undefined
            return { data: { ...session, authEpoch, ...(restriction ? { restriction } : {}) } }
          },
          after: async (session, ctx) => {
            // A recovery or resume that removed every method after the checks above would have
            // missed this session: it was not written yet. Read the epoch again now that it is.
            const authEpoch = (session as { authEpoch?: number }).authEpoch ?? 0
            const stale =
              (await epochChanged(session.userId, authEpoch)) ||
              (!!ctx?.path?.startsWith("/callback/") && !(await hasProviderLink(prisma, session.userId, callbackProvider(ctx))))
            if (stale) {
              await deleteSession(prisma, session.token)
              throw credentialsChanged()
            }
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
        const decision = checkEndpoint(ctx.path, ctx.body, policySession, { oidcProviders: oidcIds, emailCodes, previewLogin: withPreviewLogin })
        if (!decision.allow) {
          throw new APIError(decision.status === 404 ? "NOT_FOUND" : decision.status === 401 ? "UNAUTHORIZED" : decision.status === 400 ? "BAD_REQUEST" : "FORBIDDEN", {
            message: decision.code.toLowerCase().replaceAll("_", " "),
            code: decision.code,
          })
        }
        const body = (ctx.body ?? {}) as Record<string, unknown>
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : ""

        if (current) {
          pinned = { userId: current.user.id, authEpoch: (current.session as { authEpoch?: number }).authEpoch ?? 0 }
          // A session from an older epoch is left over from before a recovery or resume.
          if (await epochChanged(pinned.userId, pinned.authEpoch)) {
            await deleteSession(prisma, current.session.token)
            throw credentialsChanged()
          }
        }
        // These sign in from scratch (the email code, registration without mail, a recovery code),
        // whatever session exists.
        if (ctx.path && FRESH_START_PATHS.has(ctx.path)) pinned = null

        switch (ctx.path) {
          case "/account/register": {
            // Without mail as with it: a closed registration answers the same for every address,
            // before anything could say whether one has an account.
            if (!(await registrationOpen(env))) {
              throw new APIError("FORBIDDEN", { message: "registration closed", code: "REGISTRATION_CLOSED" })
            }
            return
          }
          case "/email-otp/send-verification-otp": {
            // Closed registration: the same answer for every address, so it reveals none of them.
            if (!(await registrationOpen(env))) {
              throw new APIError("FORBIDDEN", { message: "registration closed", code: "REGISTRATION_CLOSED" })
            }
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
            pinned = await findAuthEpochByEmail(prisma, email)
            // Other clients can spend the address limit, so it does not hold back a browser this
            // account signed in from before. Looked up only when the request has a device cookie,
            // so requests without one take the same path for every address.
            const device = readDeviceToken(ctx.getCookie(deviceCookieName(secureCookies)))
            const known = !!device && !!pinned && (await isKnownDevice(env.DB, pinned.userId, await sha256Hex(device)))
            if (!known) {
              const address = await hitThrottle(prisma, keys.address, LIMITS.passwordPerAddress.attempts, LIMITS.passwordPerAddress.windowSeconds)
              if (!address.allowed) throw tooMany("TOO_MANY_ATTEMPTS", address.retryAfter)
            }
            return
          }
          case "/passkey/verify-authentication": {
            const response = body.response as { id?: unknown } | undefined
            pinned = typeof response?.id === "string" ? await findAuthEpochByPasskey(prisma, response.id) : null
            // Every passkey sign-in carries a pin: a passkey not found here is refused, even if it
            // appears a moment later (it could be one that a recovery or resume is removing).
            if (!pinned) throw new APIError("UNAUTHORIZED", { message: "Passkey not found", code: "PASSKEY_NOT_FOUND" })
            return
          }
          case "/two-factor/verify-totp":
          case "/two-factor/verify-backup-code": {
            const challengeUser = await twoFactorChallengeUser(ctx)
            const userId = current?.user.id ?? challengeUser
            if (!userId) return // Better Auth answers that the challenge is invalid
            const authEpoch = current ? pinned!.authEpoch : await findAuthEpoch(prisma, userId)
            if (authEpoch === null) return
            pinned = { userId, authEpoch }
            // Counted before the code is checked, so parallel guesses cannot slip through. Also
            // for the account behind the challenge cookie when a session of another account comes
            // with it, since Better Auth may fall back to the cookie.
            const users = [...new Set([userId, challengeUser].filter((id): id is string => !!id))]
            const limits = await Promise.all(
              users.map((id) => hitThrottle(prisma, `2fa-fail:${id}`, LIMITS.twoFactorPerUser.attempts, LIMITS.twoFactorPerUser.windowSeconds)),
            )
            const limit = limits.find((l) => !l.allowed) ?? limits[0]
            if (!limit.allowed) throw tooMany("TOO_MANY_ATTEMPTS", limit.retryAfter)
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
            if (m.passkeyCount <= 1 && !m.hasPassword && !usableLinks(m.linkedProviders).length) {
              throw new APIError("BAD_REQUEST", { message: "This is your last way to sign in", code: "LAST_SIGN_IN_METHOD" })
            }
            return
          }
          case "/unlink-account": {
            if (!current) return
            // Only provider links may be removed here (also of providers no longer configured),
            // never the password (credential) row.
            const provider = typeof body.accountId === "string" ? await findAccountProvider(prisma, current.user.id, body.accountId) : null
            if (!provider || provider === CREDENTIAL_PROVIDER) {
              throw new APIError("BAD_REQUEST", { message: "Only linked providers can be unlinked", code: "UNSUPPORTED_PROVIDER" })
            }
            const m = await findSignInMethods(prisma, current.user.id)
            const otherLinks = usableLinks(m.linkedProviders).filter((id) => id !== provider)
            if (m.passkeyCount === 0 && !m.hasPassword && !otherLinks.length) {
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
          case "/two-factor/verify-totp":
          case "/two-factor/verify-backup-code": {
            if (!failed && pinned) await clearThrottle(prisma, `2fa-fail:${pinned.userId}`)
            return
          }
          case "/callback/:id": {
            // Linking a provider: the link must not outlive a recovery that started meanwhile. (Hooks
            // see Better Auth's path template, not the concrete /callback/<id>.)
            if (pinned && (await epochChanged(pinned.userId, pinned.authEpoch))) {
              await evictStaleWrites(prisma, env.DB, pinned.userId, requestStartedAt)
            }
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
            if (!current) {
              // The session was removed while the passkey was being stored (recovery or resume).
              if (pinned && (await epochChanged(pinned.userId, pinned.authEpoch))) {
                await evictStaleWrites(prisma, env.DB, pinned.userId, requestStartedAt)
              }
              return
            }
            if (pinned && (await epochChanged(pinned.userId, pinned.authEpoch))) {
              await evictStaleWrites(prisma, env.DB, pinned.userId, requestStartedAt)
              throw credentialsChanged()
            }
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
      ...(emailCodes ? [emailOTP({
        otpLength: 6,
        expiresIn: 600,
        allowedAttempts: 3,
        storeOTP: "hashed",
        resendStrategy: "rotate",
        // Runs in the background, so both answers take the same time.
        async sendVerificationOTP({ email, otp, type }, ctx) {
          if (type !== "sign-in") return
          const mailCtx = await mailContext(env, prisma, requestLocale(ctx?.request))
          const existing = await findUserByEmail(prisma, email)
          const mail = existing?.onboardingCompleted ? accountExistsMail(email, mailCtx) : registrationCodeMail(email, otp, mailCtx)
          await sendMail(env, mail)
        },
      })] : []),
      passkey({
        rpID: appUrl.hostname,
        rpName: instance.name,
        origin: appUrl.origin,
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
      }),
      twoFactor({ issuer: instance.name }),
      admin({
        defaultRole: "user",
        adminUserIds,
      }),
      ...(withTurnstile
        ? [
            captcha({
              provider: "cloudflare-turnstile",
              secretKey: env.TURNSTILE_SECRET_KEY,
              endpoints: CAPTCHA_ENDPOINTS,
              // Cloudflare's test keys report a placeholder hostname; real keys must match the app.
              ...(isTestTurnstile ? {} : { allowedHostnames: [appUrl.hostname] }),
            }),
          ]
        : []),
      skylearnAccount({ prisma, db: env.DB, secret, oidcProviders: oidcIds, adminUserIds, emailCodes }),
      ...(withOidc ? [oidc] : []),
      ...(withPreviewLogin ? [previewLogin({ prisma, db: env.DB })] : []),
      // Last, after the two-factor plugin's hook (see auth/sign-in-alerts.ts).
      signInAlerts({
        env,
        prisma,
        db: env.DB,
        background,
        oidcProviders: oidcProviders.map((provider) => ({ id: provider.id, name: provider.name })),
        mailEnabled: emailCodes,
        secure: secureCookies,
      }),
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

/** The provider of an OAuth callback (/callback/:id); empty when the context has none. */
function callbackProvider(ctx: { params?: Record<string, unknown> } | null | undefined): string {
  const id = ctx?.params?.id
  return typeof id === "string" ? id : ""
}

function credentialsChanged() {
  return new APIError("UNAUTHORIZED", { message: "The sign-in methods of this account changed", code: "CREDENTIALS_CHANGED" })
}

/** The account behind the pending two-factor challenge (signed cookie → verification row). */
async function twoFactorChallengeUser(ctx: GenericEndpointContext): Promise<string | null> {
  const cookie = ctx.context.createAuthCookie(TWO_FACTOR_COOKIE_NAME)
  const identifier = await ctx.getSignedCookie(cookie.name, ctx.context.secret)
  if (!identifier) return null
  const row = await ctx.context.internalAdapter.findVerificationValue(identifier)
  return row && new Date(row.expiresAt) > new Date() ? row.value : null
}

function tooMany(code: string, retryAfter: number) {
  return new APIError("TOO_MANY_REQUESTS", { message: "Too many requests", code, retryAfter }, { "Retry-After": String(retryAfter) })
}

export type Auth = ReturnType<typeof createAuth>
