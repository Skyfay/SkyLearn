import { describe, expect, it } from "vitest"
import { checkEndpoint, exposedEndpoints } from "./policy"

const now = new Date("2026-12-16T12:00:00Z")
const fresh = { restriction: null, createdAt: new Date(now.getTime() - 60_000) }
const stale = { restriction: null, createdAt: new Date(now.getTime() - 3_600_000) }
const setup = { restriction: "setup", createdAt: new Date(now.getTime() - 60_000) }
const recovery = { restriction: "recovery", createdAt: new Date(now.getTime() - 60_000) }

const context = { oidcProviders: ["idp", "other-idp"], emailCodes: true }
const allowed = (path: string, body: unknown, session: Parameters<typeof checkEndpoint>[2]) =>
  checkEndpoint(path, body, session, context, now)

describe("endpoint policy", () => {
  it("answers 404 for every endpoint that is not on the list", () => {
    for (const path of [
      "/sign-up/email",
      "/sign-in/username",
      "/sign-in/magic-link",
      "/request-password-reset",
      "/reset-password",
      "/email-otp/request-password-reset",
      "/email-otp/reset-password",
      "/forget-password/email-otp",
      "/email-otp/verify-email",
      "/email-otp/check-verification-otp",
      "/two-factor/send-otp",
      "/two-factor/verify-otp",
      "/two-factor/get-totp-uri",
      "/admin/impersonate-user",
      "/admin/set-role",
      "/admin/list-users",
      "/update-user",
      "/change-email",
      "/get-access-token",
      "/refresh-token",
      "/account-info",
      "/revoke-sessions",
      "/delete-user/callback",
      "/set-password",
      undefined,
    ]) {
      expect(allowed(path as string, {}, fresh), String(path)).toEqual({ allow: false, status: 404, code: "NOT_FOUND" })
    }
  })

  it("exposes no admin endpoint yet", () => {
    expect(exposedEndpoints.filter((p) => p.startsWith("/admin"))).toEqual([])
  })

  it("only sends sign-in codes and never takes extra sign-up fields", () => {
    expect(allowed("/email-otp/send-verification-otp", { email: "a@b.ch", type: "sign-in" }, null).allow).toBe(true)
    expect(allowed("/email-otp/send-verification-otp", { email: "a@b.ch", type: "forget-password" }, null)).toMatchObject({ status: 400 })
    expect(allowed("/sign-in/email-otp", { email: "a@b.ch", otp: "123456" }, null).allow).toBe(true)
    expect(allowed("/sign-in/email-otp", { email: "a@b.ch", otp: "123456", name: "x" }, null)).toMatchObject({ code: "UNEXPECTED_FIELD" })
    expect(allowed("/sign-in/email-otp", { email: "a@b.ch", otp: "1", image: "https://evil" }, null)).toMatchObject({ code: "UNEXPECTED_FIELD" })
    expect(allowed("/sign-in/email-otp", { email: "a@b.ch", otp: "1", role: "admin" }, null)).toMatchObject({ code: "UNEXPECTED_FIELD" })
  })

  it("offers registration without a code only on instances without mail", () => {
    const noMail = { ...context, emailCodes: false }
    const notFound = { allow: false, status: 404, code: "NOT_FOUND" }
    expect(allowed("/account/register", { email: "a@b.ch" }, null)).toEqual(notFound)
    expect(checkEndpoint("/account/register", { email: "a@b.ch" }, null, noMail, now).allow).toBe(true)
    expect(checkEndpoint("/account/register", { email: "a@b.ch", name: "x" }, null, noMail, now)).toMatchObject({ code: "UNEXPECTED_FIELD" })
    expect(checkEndpoint("/account/register", { email: "a@b.ch", emailVerified: true }, null, noMail, now)).toMatchObject({ code: "UNEXPECTED_FIELD" })
    // A restricted session cannot use it to jump to another account's setup.
    expect(checkEndpoint("/account/register", { email: "a@b.ch" }, setup, noMail, now)).toMatchObject({ code: "SETUP_REQUIRED" })
    // Without mail there are no codes to send or check.
    expect(checkEndpoint("/email-otp/send-verification-otp", { email: "a@b.ch", type: "sign-in" }, null, noMail, now)).toEqual(notFound)
    expect(checkEndpoint("/sign-in/email-otp", { email: "a@b.ch", otp: "123456" }, null, noMail, now)).toEqual(notFound)
    // Everything else stays as it is.
    expect(checkEndpoint("/sign-in/email", { email: "a@b.ch", password: "x" }, null, noMail, now).allow).toBe(true)
    expect(checkEndpoint("/account/recover", { email: "a@b.ch", code: "x" }, null, noMail, now).allow).toBe(true)
  })

  it("allows only configured OpenID Connect providers and no ID-token sign-in", () => {
    expect(allowed("/sign-in/social", { provider: "idp", callbackURL: "/dashboard" }, null).allow).toBe(true)
    expect(allowed("/sign-in/social", { provider: "other-idp" }, null).allow).toBe(true)
    expect(allowed("/sign-in/social", { provider: "google" }, null)).toMatchObject({ code: "UNSUPPORTED_PROVIDER" })
    expect(allowed("/sign-in/social", { provider: "credential" }, null)).toMatchObject({ code: "UNSUPPORTED_PROVIDER" })
    expect(allowed("/sign-in/social", { provider: ["idp"] }, null)).toMatchObject({ code: "UNSUPPORTED_PROVIDER" })
    expect(allowed("/link-social", { provider: "google" }, fresh)).toMatchObject({ code: "UNSUPPORTED_PROVIDER" })
    expect(checkEndpoint("/sign-in/social", { provider: "idp" }, null, { oidcProviders: [], emailCodes: true }, now)).toMatchObject({ code: "UNSUPPORTED_PROVIDER" })
    expect(allowed("/sign-in/social", { provider: "idp", idToken: { token: "x" } }, null)).toMatchObject({ code: "UNEXPECTED_FIELD" })
    expect(allowed("/unlink-account", { accountId: "x", providerId: "idp" }, fresh)).toMatchObject({ code: "UNEXPECTED_FIELD" })
  })

  it("requires a session where needed", () => {
    expect(allowed("/list-sessions", undefined, null)).toMatchObject({ status: 401 })
    expect(allowed("/passkey/generate-register-options", undefined, null)).toMatchObject({ status: 401 })
    expect(allowed("/account/finish-setup", {}, null)).toMatchObject({ status: 401 })
  })

  it("keeps setup and recovery sessions inside setup", () => {
    for (const session of [setup, recovery]) {
      expect(allowed("/get-session", undefined, session).allow).toBe(true)
      expect(allowed("/sign-out", {}, session).allow).toBe(true)
      expect(allowed("/passkey/generate-register-options", undefined, session).allow).toBe(true)
      expect(allowed("/passkey/verify-registration", { response: {} }, session).allow).toBe(true)
      expect(allowed("/account/password", { password: "x" }, session).allow).toBe(true)
      expect(allowed("/account/username", { username: "x" }, session).allow).toBe(true)
      expect(allowed("/account/finish-setup", {}, session).allow).toBe(true)
      expect(allowed("/list-sessions", undefined, session)).toMatchObject({ code: "SETUP_REQUIRED" })
      expect(allowed("/two-factor/enable", { password: "x" }, session)).toMatchObject({ code: "SETUP_REQUIRED" })
      expect(allowed("/link-social", { provider: "idp" }, session)).toMatchObject({ code: "SETUP_REQUIRED" })
      expect(allowed("/delete-user", {}, session)).toMatchObject({ code: "SETUP_REQUIRED" })
      expect(allowed("/account/recovery-codes", {}, session)).toMatchObject({ code: "SETUP_REQUIRED" })
    }
  })

  it("allows setup-only endpoints only during setup", () => {
    expect(allowed("/account/password", { password: "x" }, fresh)).toMatchObject({ code: "NOT_IN_SETUP" })
    expect(allowed("/account/finish-setup", {}, fresh)).toMatchObject({ code: "NOT_IN_SETUP" })
  })

  it("needs a recent sign-in to change how someone signs in", () => {
    for (const [path, body] of [
      ["/passkey/generate-register-options", undefined],
      ["/passkey/verify-registration", { response: {} }],
      ["/passkey/delete-passkey", { id: "x" }],
      ["/two-factor/enable", { password: "x" }],
      ["/two-factor/disable", { password: "x" }],
      ["/change-password", { currentPassword: "a", newPassword: "b" }],
      ["/link-social", { provider: "idp" }],
      ["/unlink-account", { accountId: "x" }],
      ["/delete-user", {}],
      ["/account/recovery-codes", {}],
    ] as const) {
      expect(allowed(path, body, fresh).allow, path).toBe(true)
      expect(allowed(path, body, stale), path).toMatchObject({ code: "SESSION_NOT_FRESH" })
    }
    expect(allowed("/list-sessions", undefined, stale).allow).toBe(true)
  })

  it("never lets passkey registration create a second session", () => {
    expect(allowed("/passkey/verify-registration", { response: {}, createSession: true }, fresh)).toMatchObject({ code: "UNEXPECTED_FIELD" })
  })

  it("does not let delete-user skip the fresh session with a password or token", () => {
    expect(allowed("/delete-user", { password: "x" }, stale)).toMatchObject({ code: "SESSION_NOT_FRESH" })
    expect(allowed("/delete-user", { token: "x" }, fresh)).toMatchObject({ code: "UNEXPECTED_FIELD" })
  })

  it("accepts only short, non-empty passkey names", () => {
    expect(allowed("/passkey/verify-registration", { response: {}, name: "Windows PC · Chrome" }, fresh).allow).toBe(true)
    expect(allowed("/passkey/verify-registration", { response: {} }, fresh).allow).toBe(true)
    expect(allowed("/passkey/verify-registration", { response: {}, name: "x".repeat(65) }, fresh)).toMatchObject({ code: "INVALID_PASSKEY_NAME" })
    expect(allowed("/passkey/update-passkey", { id: "x", name: "MacBook" }, stale).allow).toBe(true)
    expect(allowed("/passkey/update-passkey", { id: "x", name: "   " }, fresh)).toMatchObject({ code: "INVALID_PASSKEY_NAME" })
    expect(allowed("/passkey/update-passkey", { id: "x" }, fresh)).toMatchObject({ code: "INVALID_PASSKEY_NAME" })
    expect(allowed("/passkey/update-passkey", { id: "x", name: 3 }, fresh)).toMatchObject({ code: "INVALID_PASSKEY_NAME" })
  })
})
