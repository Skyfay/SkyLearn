// The only place that sends mail. The provider comes from MAIL_PROVIDER (config.ts): Cloudflare
// Email Service, SMTP, an HTTP API (Resend, Postmark, Brevo) or none. Sender and Reply-To come from
// MAIL_FROM and MAIL_REPLY_TO. With Cloudflare, `vite dev` only logs mails to the console.

import { instanceFromEnv } from "../html"
import { isMailAddress, readMailConfig, type MailEnv } from "./config"
import type { Mail } from "./message"
import { createMailProvider } from "./providers"

export type { Mail } from "./message"

export async function sendMail(env: Env, mail: Mail): Promise<void> {
  const config = readMailConfig(env as unknown as MailEnv)
  if (config.provider === "none") throw new Error("Mail is off (MAIL_PROVIDER none), nothing should send one")
  if (!isMailAddress(mail.to)) throw new Error("Not a valid recipient address")
  const provider = createMailProvider(config, {
    env: env as unknown as { EMAIL?: SendEmail },
    appHost: new URL(env.APP_URL).hostname,
    fetch: (input, init) => fetch(input, init),
  })
  await provider.send({ ...mail, from: { email: config.from, name: instanceFromEnv(env).name }, replyTo: config.replyTo })
}
