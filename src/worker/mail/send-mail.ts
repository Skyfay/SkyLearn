// The only place that sends mail. Switching providers (e.g. to SMTP) changes this file alone.
// Sender and Reply-To come from wrangler.jsonc; `vite dev` only logs mails to the console.

import { instanceFromEnv } from "../html"

export interface Mail {
  to: string
  subject: string
  text: string
  html?: string
}

export async function sendMail(env: Env, mail: Mail): Promise<void> {
  await env.EMAIL.send({
    from: { email: env.MAIL_FROM, name: instanceFromEnv(env).name },
    replyTo: env.MAIL_REPLY_TO,
    to: mail.to,
    subject: mail.subject,
    text: mail.text,
    html: mail.html,
  })
}
