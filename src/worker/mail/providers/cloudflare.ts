import { MailConfigError, type MailConfig } from "../config"
import type { MailProviderFactory } from "./types"

/** Cloudflare Email Service through the send_email binding EMAIL (wrangler.jsonc). */
export const cloudflareProvider: MailProviderFactory<Extract<MailConfig, { provider: "cloudflare" }>> = (_config, { env }) => ({
  async send(envelope) {
    const binding = env.EMAIL
    if (!binding) throw new MailConfigError("MAIL_PROVIDER cloudflare needs the send_email binding EMAIL in wrangler.jsonc")
    await binding.send({
      from: { email: envelope.from.email, name: envelope.from.name },
      ...(envelope.replyTo ? { replyTo: envelope.replyTo } : {}),
      to: envelope.to,
      subject: envelope.subject,
      text: envelope.text,
      html: envelope.html,
    })
  },
})
