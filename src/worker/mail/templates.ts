import { m } from "../../client/paraglide/messages.js"
import type { Mail } from "./send-mail"

// Mail texts live in messages/*.json like every UI string; the locale comes from the request.
type Locale = "en" | "de"

interface Context {
  locale: Locale
  appUrl: string
  support: string
}

/** The 6-digit code that confirms the address of a new account. */
export function registrationCodeMail(to: string, code: string, ctx: Context): Mail {
  const o = { locale: ctx.locale }
  const lines = [m.mail_code_intro({}, o), "", code, "", m.mail_code_validity({}, o), m.mail_code_ignore({}, o)]
  return compose(to, m.mail_code_subject({}, o), lines, ctx, code)
}

/** Sent instead of a code when the address already has a finished account. */
export function accountExistsMail(to: string, ctx: Context): Mail {
  const o = { locale: ctx.locale }
  const signInUrl = `${ctx.appUrl}${ctx.locale === "en" ? "" : `/${ctx.locale}`}/login`
  const lines = [
    m.mail_exists_body({}, o),
    "",
    m.mail_exists_signin({ url: signInUrl }, o),
    m.mail_exists_recover({}, o),
    "",
    m.mail_exists_ignore({}, o),
  ]
  return compose(to, m.mail_exists_subject({}, o), lines, ctx)
}

function compose(to: string, subject: string, lines: string[], ctx: Context, highlight?: string): Mail {
  const footer = m.mail_footer({ support: ctx.support }, { locale: ctx.locale })
  const text = [...lines, "", "—", "SkyLearn · skylearn.app", footer].join("\n")
  const html = [
    '<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:15px;line-height:1.5;color:#18181b;max-width:480px">',
    ...lines.map((line) =>
      line === ""
        ? ""
        : line === highlight
          ? `<p style="font-family:ui-monospace,Menlo,monospace;font-size:28px;letter-spacing:0.2em;font-weight:600;margin:16px 0">${escapeHtml(line)}</p>`
          : `<p style="margin:0 0 8px">${escapeHtml(line)}</p>`,
    ),
    `<p style="margin:24px 0 0;font-size:13px;color:#71717a">SkyLearn · skylearn.app<br>${escapeHtml(footer)}</p>`,
    "</div>",
  ].join("")
  return { to, subject, text, html }
}

export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`)
}
