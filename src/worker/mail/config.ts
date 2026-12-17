// How an instance sends mail, read from its environment (wrangler.jsonc vars and secrets). Pure, so
// it can be tested without a Worker; the providers that use it live in ./providers/.
//
//   MAIL_PROVIDER   cloudflare (default) | smtp | resend | postmark | brevo | none
//   MAIL_FROM       sender address (every provider except none)
//   MAIL_REPLY_TO   Reply-To address, also the support address shown in the app
//   SMTP_HOST, SMTP_PORT, SMTP_SECURITY (starttls | tls | none), SMTP_USER; secret SMTP_PASSWORD
//   MAIL_API_KEY    secret, the API key of resend, postmark or brevo
//   MAIL_API_URL    optional: another endpoint for the provider's API (a compatible relay)
//
// "none" sends nothing: registration then asks for no code, so the address is not confirmed.

export const MAIL_PROVIDERS = ["cloudflare", "smtp", "resend", "postmark", "brevo", "none"] as const
export type MailProviderId = (typeof MAIL_PROVIDERS)[number]

/** Providers that send through an HTTP API with an API key. */
export const HTTP_MAIL_PROVIDERS = ["resend", "postmark", "brevo"] as const
export type HttpMailProviderId = (typeof HTTP_MAIL_PROVIDERS)[number]

export const SMTP_SECURITY = ["starttls", "tls", "none"] as const
export type SmtpSecurity = (typeof SMTP_SECURITY)[number]

export interface SmtpSettings {
  host: string
  port: number
  security: SmtpSecurity
  user: string | null
  password: string | null
}

export type MailConfig =
  | { provider: "none" }
  | { provider: "cloudflare"; from: string; replyTo: string | null }
  | { provider: "smtp"; from: string; replyTo: string | null; smtp: SmtpSettings }
  | { provider: HttpMailProviderId; from: string; replyTo: string | null; apiKey: string; apiUrl: string | null }

/** The variables readMailConfig() looks at; all optional, values as Wrangler hands them over. */
export interface MailEnv {
  MAIL_PROVIDER?: unknown
  MAIL_FROM?: unknown
  MAIL_REPLY_TO?: unknown
  SMTP_HOST?: unknown
  SMTP_PORT?: unknown
  SMTP_SECURITY?: unknown
  SMTP_USER?: unknown
  SMTP_PASSWORD?: unknown
  MAIL_API_KEY?: unknown
  MAIL_API_URL?: unknown
}

export class MailConfigError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "MailConfigError"
  }
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"])

function text(value: unknown): string | null {
  if (typeof value === "number") return String(value)
  return typeof value === "string" && value.trim() ? value.trim() : null
}

/** A bare address (no display name). CR, LF, angle brackets and spaces are never allowed, so an
 * address cannot smuggle headers or SMTP commands. */
export function isMailAddress(value: string): boolean {
  return value.length <= 254 && /^[^\s<>()",;:@\\]+@[^\s<>()",;:@\\]+\.[^\s<>()",;:@\\]+$/.test(value)
}

function address(env: MailEnv, name: "MAIL_FROM" | "MAIL_REPLY_TO", required: boolean): string | null {
  const value = text(env[name])
  if (!value) {
    if (required) throw new MailConfigError(`${name} is missing`)
    return null
  }
  if (!isMailAddress(value)) throw new MailConfigError(`${name} is not a valid email address`)
  return value
}

/** The provider an instance uses; MAIL_PROVIDER unset means Cloudflare Email Service. */
export function mailProviderId(env: MailEnv): MailProviderId {
  const value = text(env.MAIL_PROVIDER)?.toLowerCase() ?? "cloudflare"
  if (!(MAIL_PROVIDERS as readonly string[]).includes(value)) {
    throw new MailConfigError(`MAIL_PROVIDER "${value}" is unknown; use one of ${MAIL_PROVIDERS.join(", ")}`)
  }
  return value as MailProviderId
}

/** Whether new accounts confirm their address with a code by email (every provider except none). */
export function emailCodesEnabled(env: MailEnv): boolean {
  return mailProviderId(env) !== "none"
}

/** Reads and checks the whole mail configuration; throws MailConfigError for anything missing or wrong. */
export function readMailConfig(env: MailEnv): MailConfig {
  const provider = mailProviderId(env)
  if (provider === "none") return { provider }
  const from = address(env, "MAIL_FROM", true)!
  const replyTo = address(env, "MAIL_REPLY_TO", false)

  if (provider === "cloudflare") return { provider, from, replyTo }

  if (provider === "smtp") {
    const host = text(env.SMTP_HOST)
    if (!host) throw new MailConfigError("SMTP_HOST is missing")
    if (!/^[a-z0-9.-]+$/i.test(host) && !/^\[[0-9a-f:.]+\]$/i.test(host)) throw new MailConfigError("SMTP_HOST is not a host name")
    const securityText = text(env.SMTP_SECURITY)?.toLowerCase() ?? "starttls"
    if (!(SMTP_SECURITY as readonly string[]).includes(securityText)) {
      throw new MailConfigError(`SMTP_SECURITY "${securityText}" is unknown; use one of ${SMTP_SECURITY.join(", ")}`)
    }
    const security = securityText as SmtpSecurity
    const portText = text(env.SMTP_PORT)
    const port = portText === null ? (security === "tls" ? 465 : 587) : Number(portText)
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw new MailConfigError("SMTP_PORT is not a port number")
    // Cloudflare Workers cannot open connections to port 25.
    if (port === 25) throw new MailConfigError("SMTP_PORT 25 is blocked for Workers; use 587 (starttls) or 465 (tls)")
    const user = text(env.SMTP_USER)
    const password = typeof env.SMTP_PASSWORD === "string" && env.SMTP_PASSWORD ? env.SMTP_PASSWORD : null
    if (user && !password) throw new MailConfigError("SMTP_USER is set, but the secret SMTP_PASSWORD is missing")
    // A password never travels over an unencrypted connection.
    if (user && security === "none") throw new MailConfigError("SMTP_SECURITY none cannot be used with SMTP_USER; use starttls or tls")
    return { provider, from, replyTo, smtp: { host, port, security, user, password: user ? password : null } }
  }

  const apiKey = typeof env.MAIL_API_KEY === "string" ? env.MAIL_API_KEY.trim() : ""
  if (!apiKey) throw new MailConfigError(`MAIL_PROVIDER ${provider} needs the secret MAIL_API_KEY`)
  const rawUrl = text(env.MAIL_API_URL)
  let apiUrl: string | null = null
  if (rawUrl) {
    let url: URL
    try {
      url = new URL(rawUrl)
    } catch {
      throw new MailConfigError("MAIL_API_URL is not a URL")
    }
    const local = LOCAL_HOSTS.has(url.hostname)
    if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new MailConfigError("MAIL_API_URL must use https")
    apiUrl = url.toString()
  }
  return { provider, from, replyTo, apiKey, apiUrl }
}
