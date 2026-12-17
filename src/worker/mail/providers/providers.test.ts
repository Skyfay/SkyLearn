import { describe, expect, it, vi } from "vitest"
import { MailConfigError, readMailConfig, type MailConfig } from "../config"
import type { Envelope } from "../message"
import { httpMailRequest, MailApiError } from "./http"
import { createMailProvider, type ProviderContext } from "./index"

const envelope: Envelope = {
  from: { email: "no-reply@example.com", name: "SkyLearn" },
  replyTo: "support@example.com",
  to: "ada@example.com",
  subject: "Your code",
  text: "Your code: 123456",
  html: "<p>123456</p>",
}

const http = (provider: "resend" | "postmark" | "brevo", extra: Record<string, string> = {}) =>
  readMailConfig({ MAIL_PROVIDER: provider, MAIL_FROM: "no-reply@example.com", MAIL_API_KEY: "key-123", ...extra }) as Extract<
    MailConfig,
    { provider: typeof provider }
  >

function context(overrides: Partial<ProviderContext> = {}): ProviderContext {
  return { env: {}, appHost: "learn.example.com", fetch: vi.fn<typeof fetch>(), ...overrides }
}

const body = (init: RequestInit) => JSON.parse(init.body as string) as Record<string, unknown>

describe("HTTP API requests", () => {
  it("Resend: bearer key, from as one string, reply_to", () => {
    const { url, init } = httpMailRequest(http("resend"), envelope)
    expect(url).toBe("https://api.resend.com/emails")
    expect(init.method).toBe("POST")
    expect(init.headers).toMatchObject({ Authorization: "Bearer key-123", "Content-Type": "application/json" })
    expect(body(init)).toEqual({
      from: "SkyLearn <no-reply@example.com>",
      to: ["ada@example.com"],
      subject: "Your code",
      text: "Your code: 123456",
      html: "<p>123456</p>",
      reply_to: "support@example.com",
    })
  })

  it("Postmark: server token header and its field names", () => {
    const { url, init } = httpMailRequest(http("postmark"), envelope)
    expect(url).toBe("https://api.postmarkapp.com/email")
    expect(init.headers).toMatchObject({ "X-Postmark-Server-Token": "key-123", Accept: "application/json" })
    expect(body(init)).toEqual({
      From: "SkyLearn <no-reply@example.com>",
      To: "ada@example.com",
      Subject: "Your code",
      TextBody: "Your code: 123456",
      HtmlBody: "<p>123456</p>",
      ReplyTo: "support@example.com",
      MessageStream: "outbound",
    })
  })

  it("Brevo: api-key header and sender object", () => {
    const { url, init } = httpMailRequest(http("brevo"), envelope)
    expect(url).toBe("https://api.brevo.com/v3/smtp/email")
    expect(init.headers).toMatchObject({ "api-key": "key-123" })
    expect(body(init)).toEqual({
      sender: { email: "no-reply@example.com", name: "SkyLearn" },
      to: [{ email: "ada@example.com" }],
      subject: "Your code",
      textContent: "Your code: 123456",
      htmlContent: "<p>123456</p>",
      replyTo: { email: "support@example.com" },
    })
  })

  it("leaves out HTML and Reply-To when the mail has none", () => {
    for (const provider of ["resend", "postmark", "brevo"] as const) {
      const keys = Object.keys(body(httpMailRequest(http(provider), { ...envelope, html: undefined, replyTo: null }).init)).map((k) => k.toLowerCase())
      expect(keys.filter((key) => key.includes("html") || key.includes("reply")), provider).toEqual([])
    }
  })

  it("sends to MAIL_API_URL instead when it is set", () => {
    expect(httpMailRequest(http("resend", { MAIL_API_URL: "https://relay.example.com/send" }), envelope).url).toBe("https://relay.example.com/send")
  })

  it("puts the key only in the header", () => {
    for (const provider of ["resend", "postmark", "brevo"] as const) {
      expect(httpMailRequest(http(provider), envelope).init.body as string).not.toContain("key-123")
    }
  })
})

describe("HTTP API provider", () => {
  it("posts the request and accepts any 2xx answer", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response('{"id":"1"}', { status: 202 }))
    await createMailProvider(http("postmark"), context({ fetch })).send(envelope)
    expect(fetch).toHaveBeenCalledOnce()
    expect(fetch.mock.calls[0][0]).toBe("https://api.postmarkapp.com/email")
  })

  it("throws the provider's answer (status and a short excerpt) when it refuses", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockResolvedValue(new Response(`{"message":"domain not verified"}${" ".repeat(500)}x`, { status: 422 }))
    const error = await createMailProvider(http("resend"), context({ fetch }))
      .send(envelope)
      .catch((e: unknown) => e)
    expect(error).toBeInstanceOf(MailApiError)
    expect((error as MailApiError).status).toBe(422)
    expect((error as Error).message).toBe('resend refused the mail: 422 {"message":"domain not verified"} x')
    expect((error as Error).message).not.toContain("key-123")
  })

  it("passes network errors on", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>().mockRejectedValue(new TypeError("fetch failed"))
    await expect(createMailProvider(http("brevo"), context({ fetch })).send(envelope)).rejects.toThrow("fetch failed")
  })
})

describe("Cloudflare provider", () => {
  const config = readMailConfig({ MAIL_FROM: "no-reply@example.com", MAIL_REPLY_TO: "support@example.com" })

  it("hands the mail to the send_email binding", async () => {
    const send = vi.fn().mockResolvedValue({ messageId: "1" })
    await createMailProvider(config, context({ env: { EMAIL: { send } as unknown as SendEmail } })).send(envelope)
    expect(send).toHaveBeenCalledWith({
      from: { email: "no-reply@example.com", name: "SkyLearn" },
      replyTo: "support@example.com",
      to: "ada@example.com",
      subject: "Your code",
      text: "Your code: 123456",
      html: "<p>123456</p>",
    })
  })

  it("leaves out Reply-To when there is none", async () => {
    const send = vi.fn().mockResolvedValue({ messageId: "1" })
    await createMailProvider(config, context({ env: { EMAIL: { send } as unknown as SendEmail } })).send({ ...envelope, replyTo: null })
    expect(send.mock.calls[0][0]).not.toHaveProperty("replyTo")
  })

  it("explains a missing binding", async () => {
    await expect(createMailProvider(config, context()).send(envelope)).rejects.toThrow(/needs the send_email binding EMAIL/)
  })
})

describe("no mail", () => {
  it("never sends", async () => {
    const fetch = vi.fn<typeof globalThis.fetch>()
    const provider = createMailProvider({ provider: "none" }, context({ fetch }))
    await expect(provider.send(envelope)).rejects.toThrow(MailConfigError)
    expect(fetch).not.toHaveBeenCalled()
  })
})
