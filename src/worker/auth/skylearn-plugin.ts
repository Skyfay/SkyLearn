import type { BetterAuthPlugin } from "better-auth"
import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api"
import { setSessionCookie } from "better-auth/cookies"
import * as z from "zod"
import { readAppearance, THEME_PREFERENCES } from "@shared/appearance"
import { ACCENTS, accentProblem } from "@shared/instance"
import { locales } from "@shared/i18n"
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@shared/password"
import { checkUsername, nextUsernameChange, normalizeUsername } from "@shared/username"
import {
  completeSetup,
  consumeRecoveryCode,
  countUnusedRecoveryCodes,
  findAuthEpoch,
  findSignInMethods,
  findUserByEmail,
  findUserProfile,
  isUsernameTaken,
  evictStaleWrites,
  replaceRecoveryCodes,
  resetUnfinishedAccount,
  saveAppearance,
  saveUsername,
  startRecovery,
  storePasswordHash,
} from "../db/accounts"
import type { PrismaClient } from "../db/client"
import { hitThrottle } from "../db/throttle"
import { limiterKey } from "../limiter-key"
import { isMailAddress } from "../mail/config"
import { isRestricted } from "./policy"
import { isPwnedPassword } from "./pwned"
import { generateRecoveryCodes, hashRecoveryCode, normalizeRecoveryCode, sha256Hex } from "./recovery-codes"

// SkyLearn's own account endpoints, as a Better Auth plugin so they share its session handling,
// origin check, rate limits and the endpoint policy (policy.ts) with every other auth endpoint.
//
//   GET  /account/overview             state for the setup and settings screens
//   GET  /account/username-available   live check while typing
//   POST /account/username             choose or change the username
//   POST /account/password             set the password during setup or recovery
//   POST /account/finish-setup         end setup or recovery; returns new recovery codes
//   POST /account/recovery-codes       replace the recovery codes
//   POST /account/appearance           keep language, theme and/or accent with the account
//   POST /account/recover              sign in with email + recovery code (session in recovery state)
//   POST /account/register             without mail only: start or resume a registration (session in setup state)

interface Deps {
  prisma: PrismaClient
  db: D1Database
  secret: string
  /** Ids of the configured OpenID Connect providers. */
  oidcProviders: string[]
  /** ADMIN_USER_IDS: admins regardless of their role column. */
  adminUserIds: string[]
  /** New accounts confirm their address by email; false: /account/register starts them instead. */
  emailCodes: boolean
}

/**
 * Recovery-code attempts per address: few from one client, many more from all clients together.
 * A code has 60 random bits, so the per-IP limits already make guessing hopeless; the per-address
 * limits only slow a spread-out attack. Anyone can spend the shared one, so once it is used up it
 * refuses wrong codes only: the owner's valid code still works.
 */
const RECOVER_LIMIT = { perClient: 5, perAddress: 100, windowSeconds: 3600 }
/** Registrations without mail per address (a resume removes what the last one added, so few are enough). */
const REGISTER_LIMIT = { attempts: 5, windowSeconds: 3600 }

export function skylearnAccount(deps: Deps) {
  const { prisma, db, secret } = deps

  async function newRecoveryCodes(userId: string, sessionToken: string): Promise<string[]> {
    const codes = generateRecoveryCodes()
    const hashes = await Promise.all(codes.map((code) => hashRecoveryCode(secret, normalizeRecoveryCode(code)!)))
    if (!(await replaceRecoveryCodes(db, userId, hashes, sessionToken))) {
      throw APIError.from("UNAUTHORIZED", { message: "The sign-in methods of this account changed", code: "CREDENTIALS_CHANGED" })
    }
    return codes
  }

  const isAdmin = (user: { id: string; role?: string | null }) => deps.adminUserIds.includes(user.id) || user.role === "admin"

  return {
    id: "skylearn-account",
    endpoints: {
      accountOverview: createAuthEndpoint(
        "/account/overview",
        { method: "GET", use: [sessionMiddleware] },
        async (ctx) => {
          const { user, session } = ctx.context.session
          const [profile, methods, recoveryCodesLeft] = await Promise.all([
            findUserProfile(prisma, user.id),
            findSignInMethods(prisma, user.id),
            countUnusedRecoveryCodes(prisma, user.id),
          ])
          if (!profile) throw APIError.from("UNAUTHORIZED", { message: "Unauthorized", code: "UNAUTHORIZED" })
          const nextChange = profile.onboardingCompleted ? nextUsernameChange(profile.usernameChangedAt) : null
          return ctx.json({
            email: profile.email,
            username: profile.username,
            usernameChangeAllowedAt: nextChange?.toISOString() ?? null,
            onboardingCompleted: profile.onboardingCompleted,
            restriction: (session as { restriction?: string | null }).restriction ?? null,
            twoFactorEnabled: !!profile.twoFactorEnabled,
            methods,
            recoveryCodesLeft,
            isAdmin: isAdmin(user),
            appearance: readAppearance(profile),
          })
        },
      ),

      setAppearance: createAuthEndpoint(
        "/account/appearance",
        {
          method: "POST",
          use: [sessionMiddleware],
          body: z.object({
            locale: z.enum(["auto", ...locales] as [string, ...string[]]).optional(),
            theme: z.enum(THEME_PREFERENCES).optional(),
            // A preset, or the user's own colour if it works in both themes (accentProblem()).
            accent: z
              .union([z.enum(["instance", ...ACCENTS]), z.string().regex(/^#[0-9a-f]{6}$/).refine((hex) => accentProblem(hex) === null)])
              .optional(),
          }),
        },
        async (ctx) => {
          // "auto" clears the language (each device then follows its browser), "instance" the accent.
          const { locale, theme, accent } = ctx.body
          await saveAppearance(prisma, ctx.context.session.user.id, {
            theme,
            locale: locale === "auto" ? null : locale,
            accent: accent === "instance" ? null : accent,
          })
          return ctx.json({ ok: true })
        },
      ),

      usernameAvailable: createAuthEndpoint(
        "/account/username-available",
        { method: "GET", use: [sessionMiddleware], query: z.object({ username: z.string().max(64) }) },
        async (ctx) => {
          const username = normalizeUsername(ctx.query.username)
          const problem = checkUsername(username, { allowReserved: isAdmin(ctx.context.session.user) })
          if (problem) return ctx.json({ username, available: false, problem })
          const taken = await isUsernameTaken(prisma, username, ctx.context.session.user.id)
          return ctx.json({ username, available: !taken, problem: taken ? "taken" : null })
        },
      ),

      setUsername: createAuthEndpoint(
        "/account/username",
        { method: "POST", use: [sessionMiddleware], body: z.object({ username: z.string().max(64) }) },
        async (ctx) => {
          const userId = ctx.context.session.user.id
          const username = normalizeUsername(ctx.body.username)
          const problem = checkUsername(username, { allowReserved: isAdmin(ctx.context.session.user) })
          if (problem) throw APIError.from("BAD_REQUEST", { message: "Invalid username", code: `USERNAME_${problem.toUpperCase()}` })
          const profile = await findUserProfile(prisma, userId)
          if (!profile) throw APIError.from("UNAUTHORIZED", { message: "Unauthorized", code: "UNAUTHORIZED" })
          if (profile.username === username) return ctx.json({ username })
          // Free changes until setup is done; afterwards one change per 30 days.
          if (profile.onboardingCompleted && profile.username) {
            const next = nextUsernameChange(profile.usernameChangedAt)
            if (next) {
              throw APIError.from("FORBIDDEN", {
                message: `The username can be changed again on ${next.toISOString()}`,
                code: "USERNAME_CHANGE_TOO_SOON",
              })
            }
          }
          const result = await saveUsername(prisma, userId, username, profile.onboardingCompleted)
          if (result === "taken") throw APIError.from("CONFLICT", { message: "Username taken", code: "USERNAME_TAKEN" })
          return ctx.json({ username })
        },
      ),

      setPassword: createAuthEndpoint(
        "/account/password",
        { method: "POST", use: [sessionMiddleware], body: z.object({ password: z.string() }) },
        async (ctx) => {
          const startedAt = new Date()
          const { user, session } = ctx.context.session
          const restriction = (session as { restriction?: string | null }).restriction
          if (!isRestricted({ restriction, createdAt: session.createdAt })) {
            throw APIError.from("FORBIDDEN", { message: "Only during setup or recovery", code: "NOT_IN_SETUP" })
          }
          const { password } = ctx.body
          if (password.length < PASSWORD_MIN_LENGTH) throw APIError.from("BAD_REQUEST", { message: "Password too short", code: "PASSWORD_TOO_SHORT" })
          if (password.length > PASSWORD_MAX_LENGTH) throw APIError.from("BAD_REQUEST", { message: "Password too long", code: "PASSWORD_TOO_LONG" })
          const methods = await findSignInMethods(prisma, user.id)
          // A new account sets its password once; replacing it is only possible in recovery.
          if (restriction === "setup" && methods.hasPassword) {
            throw APIError.from("BAD_REQUEST", { message: "Password already set", code: "PASSWORD_ALREADY_SET" })
          }
          if (await isPwnedPassword(password)) {
            throw APIError.from("BAD_REQUEST", { message: "This password appears in data breaches", code: "PASSWORD_COMPROMISED" })
          }
          await storePasswordHash(prisma, user.id, await ctx.context.password.hash(password))
          // A recovery or email-code resume that ran meanwhile removed every method; this password
          // belongs to whoever held the setup before it, so it goes as well.
          if ((await findAuthEpoch(prisma, user.id)) !== ((session as { authEpoch?: number }).authEpoch ?? 0)) {
            await evictStaleWrites(prisma, db, user.id, startedAt)
            throw APIError.from("UNAUTHORIZED", { message: "The sign-in methods of this account changed", code: "CREDENTIALS_CHANGED" })
          }
          return ctx.json({ ok: true })
        },
      ),

      finishSetup: createAuthEndpoint(
        "/account/finish-setup",
        { method: "POST", use: [sessionMiddleware] },
        async (ctx) => {
          const { user, session } = ctx.context.session
          const restriction = (session as { restriction?: string | null }).restriction
          if (restriction !== "setup" && restriction !== "recovery") {
            throw APIError.from("FORBIDDEN", { message: "Only during setup or recovery", code: "NOT_IN_SETUP" })
          }
          const profile = await findUserProfile(prisma, user.id)
          if (!profile?.username) throw APIError.from("BAD_REQUEST", { message: "Choose a username first", code: "USERNAME_REQUIRED" })

          // Recovery and resume removed every older method; one that a request still running then
          // stored is removed by that request (auth epoch), so whatever exists now is new.
          const methods = await findSignInMethods(prisma, user.id)
          const usableLinks = methods.linkedProviders.filter((id) => deps.oidcProviders.includes(id))
          if (!methods.hasPassword && methods.passkeyCount === 0 && !usableLinks.length) {
            throw APIError.from("BAD_REQUEST", { message: "Add a passkey or a password first", code: "SIGN_IN_METHOD_REQUIRED" })
          }

          if (!(await completeSetup(db, user.id, session.token))) {
            throw APIError.from("UNAUTHORIZED", { message: "The sign-in methods of this account changed", code: "CREDENTIALS_CHANGED" })
          }
          const recoveryCodes = await newRecoveryCodes(user.id, session.token)
          return ctx.json({ recoveryCodes })
        },
      ),

      regenerateRecoveryCodes: createAuthEndpoint(
        "/account/recovery-codes",
        { method: "POST", use: [sessionMiddleware] },
        async (ctx) => {
          const profile = await findUserProfile(prisma, ctx.context.session.user.id)
          if (!profile?.onboardingCompleted) throw APIError.from("FORBIDDEN", { message: "Finish setup first", code: "SETUP_REQUIRED" })
          return ctx.json({ recoveryCodes: await newRecoveryCodes(profile.id, ctx.context.session.session.token) })
        },
      ),

      register: createAuthEndpoint(
        "/account/register",
        { method: "POST", body: z.object({ email: z.string().max(254) }) },
        async (ctx) => {
          // Only on instances without mail (MAIL_PROVIDER none); the policy refuses it as well.
          if (deps.emailCodes) throw APIError.from("NOT_FOUND", { message: "Not found", code: "NOT_FOUND" })
          const email = ctx.body.email.trim().toLowerCase()
          if (!z.email().safeParse(email).success || !isMailAddress(email)) {
            throw APIError.from("BAD_REQUEST", { message: "Invalid email", code: "INVALID_EMAIL" })
          }
          const limit = await hitThrottle(prisma, `register:${await sha256Hex(email)}`, REGISTER_LIMIT.attempts, REGISTER_LIMIT.windowSeconds)
          if (!limit.allowed) {
            throw new APIError(
              "TOO_MANY_REQUESTS",
              { message: "Too many requests", code: "TOO_MANY_ATTEMPTS", retryAfter: limit.retryAfter },
              { "Retry-After": String(limit.retryAfter) },
            )
          }
          // Without a code nothing proves the address, so a finished account is never touched: the
          // answer says that it exists (there is no mail that could say so privately instead).
          const taken = () => APIError.from("CONFLICT", { message: "An account with this email exists", code: "EMAIL_IN_USE" })
          let found = await findUserByEmail(prisma, email)
          if (found?.onboardingCompleted) throw taken()
          let created: { id: string } | null = null
          if (!found) {
            // The address is the account's sign-in name here; "verified" only means that this
            // instance asks for no confirmation (password sign-in requires the flag).
            created = await ctx.context.internalAdapter.createUser({ email, emailVerified: true, name: "" }, { method: "skylearn-register" }).catch(() => null)
            if (!created) {
              // Someone registered the same address at the same moment: continue as a resume.
              found = await findUserByEmail(prisma, email)
              if (!found) throw APIError.from("INTERNAL_SERVER_ERROR", { message: "Could not create the account", code: "REGISTER_FAILED" })
              if (found.onboardingCompleted) throw taken()
            }
          }
          const user = await ctx.context.internalAdapter.findUserById(created?.id ?? found!.id)
          if (!user) throw APIError.from("INTERNAL_SERVER_ERROR", { message: "Could not create the account", code: "REGISTER_FAILED" })
          // The session hook in auth.ts gives it the setup restriction and refuses it if the account
          // was finished meanwhile.
          const session = await ctx.context.internalAdapter.createSession(user.id, false)
          if (!session) throw APIError.from("INTERNAL_SERVER_ERROR", { message: "Could not sign in", code: "SESSION_FAILED" })
          // Resuming an unfinished setup, as with the email code: whatever was added before (by this
          // person or by someone else who started with this address) is removed, and the auth epoch
          // rises, so requests of the earlier holder that still run cannot keep anything.
          if (!created) await resetUnfinishedAccount(db, user.id, session.token)
          await setSessionCookie(ctx, { session, user })
          return ctx.json({ ok: true })
        },
      ),

      recover: createAuthEndpoint(
        "/account/recover",
        { method: "POST", body: z.object({ email: z.string().max(320), code: z.string().max(64) }) },
        async (ctx) => {
          const invalid = () => APIError.from("BAD_REQUEST", { message: "Email or recovery code is wrong", code: "INVALID_RECOVERY_CODE" })
          const email = ctx.body.email.trim().toLowerCase()
          // Per address and client, and per address from all clients, on top of the per-IP limits.
          // Counted before any lookup, so the answer is the same for unknown addresses.
          const address = await sha256Hex(email)
          const client = limiterKey(ctx.request?.headers.get("cf-connecting-ip") ?? undefined)
          const tooMany = () => APIError.from("TOO_MANY_REQUESTS", { message: "Too many attempts", code: "TOO_MANY_ATTEMPTS" })
          const perClient = await hitThrottle(prisma, `recover:${address}:${client}`, RECOVER_LIMIT.perClient, RECOVER_LIMIT.windowSeconds)
          if (!perClient.allowed) throw tooMany()
          const shared = await hitThrottle(prisma, `recover:${address}`, RECOVER_LIMIT.perAddress, RECOVER_LIMIT.windowSeconds)
          const code = normalizeRecoveryCode(ctx.body.code)
          const codeHash = await hashRecoveryCode(secret, code ?? "invalid")
          const found = await findUserByEmail(prisma, email)
          // Same queries whether or not the address exists, so timing does not reveal accounts.
          const userId = found?.onboardingCompleted && !found.banned ? found.id : "no-such-user"
          const consumed = await consumeRecoveryCode(db, userId, codeHash)
          // A used-up shared limit turns wrong codes away as "too many", never a valid one.
          if (!code || !found || !consumed) throw shared.allowed ? invalid() : tooMany()

          const user = await ctx.context.internalAdapter.findUserById(found.id)
          if (!user) throw invalid()
          // From here on only this recovery can sign in: every old method and session is gone, and
          // any session of this account stays restricted to recovery until finish-setup.
          await startRecovery(db, user.id)
          const session = await ctx.context.internalAdapter.createSession(user.id, false, { restriction: "recovery" })
          if (!session) throw APIError.from("INTERNAL_SERVER_ERROR", { message: "Could not sign in", code: "SESSION_FAILED" })
          await setSessionCookie(ctx, { session, user })
          return ctx.json({ ok: true })
        },
      ),
    },
  } satisfies BetterAuthPlugin
}
