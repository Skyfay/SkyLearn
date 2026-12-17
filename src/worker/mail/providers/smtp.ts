import type { MailConfig } from "../config"
import { smtpSend, type SmtpConnect } from "../smtp-client"
import type { MailProviderFactory } from "./types"

/** A TCP socket from the Workers runtime; port 25 is blocked there, 587 and 465 work. */
const connectWithWorkerSockets = async (): Promise<SmtpConnect> => {
  const { connect } = await import("cloudflare:sockets")
  return (settings) =>
    connect(
      { hostname: settings.host, port: settings.port },
      { secureTransport: settings.security === "tls" ? "on" : settings.security === "starttls" ? "starttls" : "off", allowHalfOpen: false },
    )
}

/** Any SMTP server (a mailbox provider, Amazon SES, Mailgun, a relay), over STARTTLS or TLS. */
export const smtpProvider: MailProviderFactory<Extract<MailConfig, { provider: "smtp" }>> = (config, { appHost }) => ({
  async send(envelope) {
    await smtpSend(await connectWithWorkerSockets(), config.smtp, envelope, { clientName: appHost })
  },
})
