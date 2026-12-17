import type { HttpMailProviderId, MailConfig } from "../config"
import { formatAddress, type Envelope } from "../message"
import type { MailProviderFactory } from "./types"

// Mail services with an HTTP API. Each entry turns an envelope into the provider's request; the
// key comes from the secret MAIL_API_KEY, the endpoint can be replaced with MAIL_API_URL.

type HttpConfig = Extract<MailConfig, { provider: HttpMailProviderId }>

interface ApiRequest {
  url: string
  headers: Record<string, string>
  body: unknown
}

const REQUESTS: Record<HttpMailProviderId, (envelope: Envelope, apiKey: string) => ApiRequest> = {
  // https://resend.com/docs/api-reference/emails/send-email
  resend: (e, apiKey) => ({
    url: "https://api.resend.com/emails",
    headers: { Authorization: `Bearer ${apiKey}` },
    body: {
      from: formatAddress(e.from.email, e.from.name),
      to: [e.to],
      subject: e.subject,
      text: e.text,
      ...(e.html ? { html: e.html } : {}),
      ...(e.replyTo ? { reply_to: e.replyTo } : {}),
    },
  }),
  // https://postmarkapp.com/developer/api/email-api
  postmark: (e, apiKey) => ({
    url: "https://api.postmarkapp.com/email",
    headers: { "X-Postmark-Server-Token": apiKey },
    body: {
      From: formatAddress(e.from.email, e.from.name),
      To: e.to,
      Subject: e.subject,
      TextBody: e.text,
      ...(e.html ? { HtmlBody: e.html } : {}),
      ...(e.replyTo ? { ReplyTo: e.replyTo } : {}),
      MessageStream: "outbound",
    },
  }),
  // https://developers.brevo.com/reference/sendtransacemail
  brevo: (e, apiKey) => ({
    url: "https://api.brevo.com/v3/smtp/email",
    headers: { "api-key": apiKey },
    body: {
      sender: { email: e.from.email, ...(e.from.name ? { name: e.from.name } : {}) },
      to: [{ email: e.to }],
      subject: e.subject,
      textContent: e.text,
      ...(e.html ? { htmlContent: e.html } : {}),
      ...(e.replyTo ? { replyTo: { email: e.replyTo } } : {}),
    },
  }),
}

/** The request a provider gets for one mail (exported for the tests). */
export function httpMailRequest(config: HttpConfig, envelope: Envelope): { url: string; init: RequestInit } {
  const request = REQUESTS[config.provider](envelope, config.apiKey)
  return {
    url: config.apiUrl ?? request.url,
    init: {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json", ...request.headers },
      body: JSON.stringify(request.body),
      signal: AbortSignal.timeout(15_000),
    },
  }
}

export class MailApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message)
    this.name = "MailApiError"
  }
}

export const httpProvider: MailProviderFactory<HttpConfig> = (config, { fetch }) => ({
  async send(envelope) {
    const { url, init } = httpMailRequest(config, envelope)
    const response = await fetch(url, init)
    if (response.ok) return
    // The provider's own words help the operator; the key is never part of them.
    const detail = (await response.text().catch(() => "")).replace(/\s+/g, " ").slice(0, 200)
    throw new MailApiError(`${config.provider} refused the mail: ${response.status} ${detail}`.trim(), response.status)
  },
})
