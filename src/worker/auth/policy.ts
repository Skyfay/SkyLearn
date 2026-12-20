// Which Better Auth endpoints the app exposes, and under what conditions.
//
// Better Auth and its plugins register many more endpoints than SkyLearn uses (sign-up with
// password, magic links, password reset by link, admin tools, OTP as a second factor, ...).
// Everything not listed here answers 404, so a plugin update cannot quietly open a new way in.
// Keys are endpoint path templates as Better Auth matched them, not raw URLs, so encoding tricks
// in the URL cannot select a different rule.
//
// A session in "setup" (new account) or "recovery" state may only finish setting up the account.
// "fresh" endpoints change how someone signs in; they need a sign-in from the last 15 minutes,
// so a stolen older session cookie cannot take over the account.

import { isValidPasskeyName } from "@shared/passkey"

export const FRESH_SESSION_SECONDS = 15 * 60

export type SessionRestriction = "setup" | "recovery"

export interface PolicySession {
  restriction: string | null | undefined
  createdAt: Date
}

interface EndpointRule {
  /** "session": a signed-in user is required. */
  access: "public" | "session"
  /** Also allowed while the session is restricted to setup or recovery. */
  duringSetup?: boolean
  /** Only allowed while the session is restricted (setup endpoints). */
  setupOnly?: boolean
  /** Needs a sign-in within FRESH_SESSION_SECONDS. */
  fresh?: boolean
  /** Allowed body fields; anything else is rejected. Undefined: the endpoint's own schema decides. */
  bodyKeys?: readonly string[]
  /** Further checks on the request body; returns an error code or null. */
  checkBody?: (body: Record<string, unknown>, context: PolicyContext) => string | null
  /** Exists only while this holds for the instance (404 otherwise). */
  enabled?: (context: PolicyContext) => boolean
}

const passkeyName = (body: Record<string, unknown>) => (isValidPasskeyName(body.name) ? null : "invalid_passkey_name")

/** What the rules need to know about the instance. */
export interface PolicyContext {
  /** Ids of the configured OpenID Connect providers (auth/oidc.ts). */
  oidcProviders: readonly string[]
  /** New accounts confirm their address with a code by email (MAIL_PROVIDER is not none). */
  emailCodes: boolean
  /** A pull request preview with the test sign-in (src/worker/preview/flag.ts). */
  previewLogin?: boolean
}

const withEmailCodes = (context: PolicyContext) => context.emailCodes
const withoutEmailCodes = (context: PolicyContext) => !context.emailCodes

const configuredProvider = (field: string) => (body: Record<string, unknown>, context: PolicyContext) =>
  typeof body[field] === "string" && context.oidcProviders.includes(body[field]) ? null : "unsupported_provider"

const rules: Record<string, EndpointRule> = {
  // Session basics
  "/get-session": { access: "public", duringSetup: true },
  "/sign-out": { access: "public", duringSetup: true, bodyKeys: [] },
  "/ok": { access: "public", duringSetup: true },
  "/error": { access: "public", duringSetup: true },

  // Registration: code by email, then a session in setup state. Never a login for finished accounts
  // (enforced with a database lookup in auth.ts). Without mail (MAIL_PROVIDER none) the address
  // goes to /account/register instead, which starts the setup without a code.
  "/email-otp/send-verification-otp": {
    access: "public",
    bodyKeys: ["email", "type"],
    checkBody: (body) => (body.type === "sign-in" ? null : "unsupported_type"),
    enabled: withEmailCodes,
  },
  "/sign-in/email-otp": { access: "public", bodyKeys: ["email", "otp"], enabled: withEmailCodes },
  "/account/register": { access: "public", bodyKeys: ["email"], enabled: withoutEmailCodes },

  // Password sign-in (Turnstile, per-address limit), then TOTP if enabled.
  "/sign-in/email": { access: "public", bodyKeys: ["email", "password", "rememberMe"] },
  "/two-factor/verify-totp": { access: "public", bodyKeys: ["code", "trustDevice"] },
  "/two-factor/verify-backup-code": { access: "public", bodyKeys: ["code", "trustDevice"] },

  // Passkey sign-in
  "/passkey/generate-authenticate-options": { access: "public" },
  "/passkey/verify-authentication": { access: "public", bodyKeys: ["response"] },

  // OpenID Connect: sign-in and callback, only with a configured provider; no ID-token sign-in.
  "/sign-in/social": {
    access: "public",
    bodyKeys: ["provider", "callbackURL", "errorCallbackURL", "newUserCallbackURL", "disableRedirect"],
    checkBody: configuredProvider("provider"),
  },
  "/callback/:id": { access: "public" },

  // Passkey registration: during setup or recovery, or later to replace the password.
  "/passkey/generate-register-options": { access: "session", duringSetup: true, fresh: true },
  "/passkey/verify-registration": {
    access: "session",
    duringSetup: true,
    fresh: true,
    bodyKeys: ["response", "name", "replacePassword"],
    checkBody: passkeyName,
  },
  "/passkey/list-user-passkeys": { access: "session" },
  "/passkey/update-passkey": {
    access: "session",
    bodyKeys: ["id", "name"],
    checkBody: (body) => (typeof body.name === "string" ? passkeyName(body) : "invalid_passkey_name"),
  },
  "/passkey/delete-passkey": { access: "session", fresh: true, bodyKeys: ["id"] },

  // TOTP for password accounts (these endpoints also ask for the password).
  "/two-factor/enable": { access: "session", fresh: true, bodyKeys: ["password"] },
  "/two-factor/disable": { access: "session", fresh: true, bodyKeys: ["password"] },
  "/two-factor/generate-backup-codes": { access: "session", fresh: true, bodyKeys: ["password"] },

  "/change-password": { access: "session", fresh: true, bodyKeys: ["currentPassword", "newPassword", "revokeOtherSessions"] },

  // Linking an OpenID Connect provider, only while signed in; never by matching email addresses.
  "/link-social": {
    access: "session",
    fresh: true,
    bodyKeys: ["provider", "callbackURL", "errorCallbackURL", "disableRedirect"],
    checkBody: configuredProvider("provider"),
  },
  "/list-accounts": { access: "session" },
  // accountId is the account row id; auth.ts checks that the row is one of the user's provider links.
  "/unlink-account": { access: "session", fresh: true, bodyKeys: ["accountId"] },

  // Sessions and account deletion
  "/list-sessions": { access: "session" },
  "/revoke-session": { access: "session", bodyKeys: ["token"] },
  "/revoke-other-sessions": { access: "session", bodyKeys: [] },
  "/delete-user": { access: "session", fresh: true, bodyKeys: [] },

  // SkyLearn's own endpoints (skylearn-plugin.ts)
  "/account/overview": { access: "session", duringSetup: true },
  "/account/username-available": { access: "session", duringSetup: true },
  "/account/username": { access: "session", duringSetup: true, bodyKeys: ["username"] },
  "/account/password": { access: "session", setupOnly: true, bodyKeys: ["password"] },
  "/account/finish-setup": { access: "session", setupOnly: true, bodyKeys: [] },
  "/account/recovery-codes": { access: "session", fresh: true, bodyKeys: [] },
  "/account/appearance": { access: "session", bodyKeys: ["locale", "theme", "accent"] },
  "/account/recover": { access: "public", bodyKeys: ["email", "code"] },

  // Pull request previews only (src/worker/preview/login.ts): sign in as the test account.
  "/preview/sign-in": { access: "public", bodyKeys: [], enabled: (context) => context.previewLogin === true },
}

export type PolicyDecision = { allow: true } | { allow: false; status: 401 | 403 | 404 | 400; code: string }

export function isRestricted(session: PolicySession | null): boolean {
  return session?.restriction === "setup" || session?.restriction === "recovery"
}

/**
 * Decides whether a request to a Better Auth endpoint may proceed. Pure: the caller supplies the
 * matched path, the parsed body and the current session (null when signed out).
 */
export function checkEndpoint(
  path: string | undefined,
  body: unknown,
  session: PolicySession | null,
  context: PolicyContext,
  now = new Date(),
): PolicyDecision {
  const rule = path ? rules[path] : undefined
  if (!rule || (rule.enabled && !rule.enabled(context))) return { allow: false, status: 404, code: "NOT_FOUND" }

  if (rule.access === "session" && !session) return { allow: false, status: 401, code: "UNAUTHORIZED" }
  if (isRestricted(session) && !rule.duringSetup && !rule.setupOnly) {
    return { allow: false, status: 403, code: "SETUP_REQUIRED" }
  }
  if (rule.setupOnly && !isRestricted(session)) return { allow: false, status: 403, code: "NOT_IN_SETUP" }
  if (rule.fresh && session && now.getTime() - session.createdAt.getTime() > FRESH_SESSION_SECONDS * 1000) {
    return { allow: false, status: 403, code: "SESSION_NOT_FRESH" }
  }

  if (rule.bodyKeys || rule.checkBody) {
    const fields = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : {}
    if (rule.bodyKeys) {
      const extra = Object.keys(fields).find((key) => !rule.bodyKeys!.includes(key))
      if (extra) return { allow: false, status: 400, code: "UNEXPECTED_FIELD" }
    }
    const problem = rule.checkBody?.(fields, context)
    if (problem) return { allow: false, status: 400, code: problem.toUpperCase() }
  }
  return { allow: true }
}

/** The endpoint paths the app exposes (for tests and documentation). */
export const exposedEndpoints = Object.keys(rules)
