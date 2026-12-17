import { describe, expect, it } from "vitest"
import { emailCodesEnabled, isMailAddress, MailConfigError, mailProviderId, readMailConfig, type MailEnv } from "./config"

const base = { MAIL_FROM: "no-reply@example.com", MAIL_REPLY_TO: "support@example.com" }
const smtp = (extra: MailEnv) => readMailConfig({ ...base, MAIL_PROVIDER: "smtp", SMTP_HOST: "smtp.example.com", ...extra })
const fails = (env: MailEnv, message: RegExp) => {
  expect(() => readMailConfig(env)).toThrow(MailConfigError)
  expect(() => readMailConfig(env)).toThrow(message)
}

describe("mail provider", () => {
  it("is Cloudflare Email Service when MAIL_PROVIDER is not set", () => {
    expect(mailProviderId({})).toBe("cloudflare")
    expect(mailProviderId({ MAIL_PROVIDER: "" })).toBe("cloudflare")
    expect(readMailConfig(base)).toEqual({ provider: "cloudflare", from: "no-reply@example.com", replyTo: "support@example.com" })
  })

  it("accepts every known provider in any case and refuses unknown ones", () => {
    for (const id of ["cloudflare", "smtp", "resend", "postmark", "brevo", "none"]) {
      expect(mailProviderId({ MAIL_PROVIDER: id.toUpperCase() })).toBe(id)
    }
    expect(() => mailProviderId({ MAIL_PROVIDER: "sendmail" })).toThrow(/MAIL_PROVIDER "sendmail" is unknown/)
  })

  it("turns email codes off only for none", () => {
    expect(emailCodesEnabled({})).toBe(true)
    expect(emailCodesEnabled({ MAIL_PROVIDER: "smtp" })).toBe(true)
    expect(emailCodesEnabled({ MAIL_PROVIDER: "none" })).toBe(false)
  })

  it("needs nothing else for none, not even a sender", () => {
    expect(readMailConfig({ MAIL_PROVIDER: "none" })).toEqual({ provider: "none" })
  })
})

describe("sender addresses", () => {
  it("requires MAIL_FROM for every provider that sends", () => {
    fails({ MAIL_PROVIDER: "cloudflare" }, /MAIL_FROM is missing/)
    fails({ MAIL_PROVIDER: "resend", MAIL_API_KEY: "k" }, /MAIL_FROM is missing/)
  })

  it("keeps Reply-To optional", () => {
    expect(readMailConfig({ MAIL_FROM: "a@example.com" })).toMatchObject({ replyTo: null })
  })

  it("refuses addresses that could carry headers or commands", () => {
    fails({ MAIL_FROM: "a@example.com\r\nBcc: x@example.com" }, /MAIL_FROM is not a valid email address/)
    fails({ MAIL_FROM: "Name <a@example.com>" }, /MAIL_FROM is not a valid email address/)
    fails({ ...base, MAIL_REPLY_TO: "support" }, /MAIL_REPLY_TO is not a valid email address/)
  })

  it("recognises plain addresses only", () => {
    expect(isMailAddress("ada@example.com")).toBe(true)
    expect(isMailAddress("ada+learn@sub.example.ch")).toBe(true)
    for (const bad of ["ada", "ada@example", "a b@example.com", "a@example.com>", "a@exa\nmple.com", "a@@example.com", `${"a".repeat(250)}@example.com`]) {
      expect(isMailAddress(bad), bad).toBe(false)
    }
  })
})

describe("SMTP settings", () => {
  it("defaults to STARTTLS on port 587", () => {
    expect(smtp({})).toEqual({
      provider: "smtp",
      from: "no-reply@example.com",
      replyTo: "support@example.com",
      smtp: { host: "smtp.example.com", port: 587, security: "starttls", user: null, password: null },
    })
  })

  it("uses port 465 for implicit TLS and takes an explicit port", () => {
    expect(smtp({ SMTP_SECURITY: "TLS" })).toMatchObject({ smtp: { port: 465, security: "tls" } })
    expect(smtp({ SMTP_PORT: "2525" })).toMatchObject({ smtp: { port: 2525 } })
    expect(smtp({ SMTP_PORT: 2587 })).toMatchObject({ smtp: { port: 2587 } })
  })

  it("takes user and password together", () => {
    expect(smtp({ SMTP_USER: "me", SMTP_PASSWORD: "secret" })).toMatchObject({ smtp: { user: "me", password: "secret" } })
    expect(() => smtp({ SMTP_USER: "me" })).toThrow(/SMTP_PASSWORD is missing/)
  })

  it("ignores a password without a user", () => {
    expect(smtp({ SMTP_PASSWORD: "secret" })).toMatchObject({ smtp: { user: null, password: null } })
  })

  it("never sends a password over an unencrypted connection", () => {
    expect(() => smtp({ SMTP_SECURITY: "none", SMTP_USER: "me", SMTP_PASSWORD: "secret" })).toThrow(/cannot be used with SMTP_USER/)
    expect(smtp({ SMTP_SECURITY: "none" })).toMatchObject({ smtp: { security: "none" } })
  })

  it("refuses what cannot work", () => {
    expect(() => readMailConfig({ ...base, MAIL_PROVIDER: "smtp" })).toThrow(/SMTP_HOST is missing/)
    expect(() => smtp({ SMTP_HOST: "smtp.example.com\r\nX" })).toThrow(/SMTP_HOST is not a host name/)
    expect(() => smtp({ SMTP_SECURITY: "ssl" })).toThrow(/SMTP_SECURITY "ssl" is unknown/)
    expect(() => smtp({ SMTP_PORT: "70000" })).toThrow(/SMTP_PORT is not a port number/)
    expect(() => smtp({ SMTP_PORT: "abc" })).toThrow(/SMTP_PORT is not a port number/)
    expect(() => smtp({ SMTP_PORT: "25" })).toThrow(/port 25 is blocked/i)
  })

  it("accepts IPv6 literals and localhost", () => {
    expect(smtp({ SMTP_HOST: "[::1]" })).toMatchObject({ smtp: { host: "[::1]" } })
    expect(smtp({ SMTP_HOST: "localhost" })).toMatchObject({ smtp: { host: "localhost" } })
  })
})

describe("HTTP API settings", () => {
  it("needs the API key for each HTTP provider", () => {
    for (const provider of ["resend", "postmark", "brevo"]) {
      fails({ ...base, MAIL_PROVIDER: provider }, new RegExp(`${provider} needs the secret MAIL_API_KEY`))
      expect(readMailConfig({ ...base, MAIL_PROVIDER: provider, MAIL_API_KEY: " key " })).toEqual({
        provider,
        from: "no-reply@example.com",
        replyTo: "support@example.com",
        apiKey: "key",
        apiUrl: null,
      })
    }
  })

  it("takes another endpoint only over https, or http on localhost", () => {
    const env = { ...base, MAIL_PROVIDER: "resend", MAIL_API_KEY: "k" }
    expect(readMailConfig({ ...env, MAIL_API_URL: "https://relay.example.com/emails" })).toMatchObject({ apiUrl: "https://relay.example.com/emails" })
    expect(readMailConfig({ ...env, MAIL_API_URL: "http://localhost:8025/emails" })).toMatchObject({ apiUrl: "http://localhost:8025/emails" })
    fails({ ...env, MAIL_API_URL: "http://relay.example.com/emails" }, /MAIL_API_URL must use https/)
    fails({ ...env, MAIL_API_URL: "not a url" }, /MAIL_API_URL is not a URL/)
  })
})
