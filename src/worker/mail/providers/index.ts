import { MailConfigError, type MailConfig, type MailProviderId } from "../config"
import { cloudflareProvider } from "./cloudflare"
import { httpProvider } from "./http"
import { smtpProvider } from "./smtp"
import type { MailProvider, MailProviderFactory, ProviderContext } from "./types"

export type { MailProvider, ProviderContext } from "./types"

/** Mail is off: nothing may try to send (registration asks for no code then). */
const noneProvider: MailProviderFactory = () => ({
  async send() {
    throw new MailConfigError("Mail is off (MAIL_PROVIDER none)")
  },
})

/** Every provider by its MAIL_PROVIDER id. A new provider needs an id in config.ts and an entry here. */
const PROVIDERS: { [K in MailProviderId]: MailProviderFactory<Extract<MailConfig, { provider: K }>> } = {
  cloudflare: cloudflareProvider,
  smtp: smtpProvider,
  resend: httpProvider,
  postmark: httpProvider,
  brevo: httpProvider,
  none: noneProvider,
}

export function createMailProvider(config: MailConfig, context: ProviderContext): MailProvider {
  const factory = PROVIDERS[config.provider] as MailProviderFactory
  return factory(config, context)
}
