import type { MailConfig } from "../config"
import type { Envelope } from "../message"

/** One way of sending mail. A new provider implements this and gets an entry in ./index.ts. */
export interface MailProvider {
  /** Sends one mail; throws when the provider refuses it or cannot be reached. */
  send(envelope: Envelope): Promise<void>
}

export interface ProviderContext {
  /** The Worker's bindings (the Cloudflare provider needs EMAIL). */
  env: { EMAIL?: SendEmail }
  /** Host name of the app (APP_URL), used where a provider wants the sender's host (SMTP EHLO). */
  appHost: string
  /** fetch, replaceable in tests. */
  fetch: typeof fetch
}

export type MailProviderFactory<C extends MailConfig = MailConfig> = (config: C, context: ProviderContext) => MailProvider
