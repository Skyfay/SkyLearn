import { m } from "../../client/paraglide/messages.js"
import { browserOf, browserVersionOf, systemOf, systemVersionOf, type System } from "@shared/user-agent"
import type { MailContext } from "./context"
import { renderMail, SUPPORT_PLACEHOLDER, type Block, type MailContent } from "./layout"
import type { Mail } from "./send-mail"

// Mail texts live in messages/*.json like every UI string; the layout is in layout.ts.

export type { MailContext } from "./context"

/** The 6-digit code that confirms the address of a new account. */
export function registrationCodeMail(to: string, code: string, ctx: MailContext): Mail {
  const o = { locale: ctx.locale }
  const b = { app: ctx.app }
  return compose(to, m.mail_code_subject(b, o), ctx, {
    title: m.mail_code_title({}, o),
    intro: m.mail_code_intro(b, o),
    blocks: [
      { kind: "code", code },
      { kind: "note", text: m.mail_code_validity({}, o) },
      { kind: "divider" },
      { kind: "text", text: m.mail_code_ignore({}, o), tone: "muted" },
    ],
  })
}

/** Sent instead of a code when the address already has a finished account. */
export function accountExistsMail(to: string, ctx: MailContext): Mail {
  const o = { locale: ctx.locale }
  const b = { app: ctx.app }
  return compose(to, m.mail_exists_subject(b, o), ctx, {
    title: m.mail_exists_title({}, o),
    intro: m.mail_exists_body(b, o),
    blocks: [
      { kind: "button", label: m.mail_exists_button({}, o), url: `${ctx.appUrl}${localePrefix(ctx)}/login` },
      { kind: "note", text: m.mail_exists_recover({}, o) },
      { kind: "divider" },
      { kind: "text", text: m.mail_exists_ignore({}, o), tone: "muted" },
    ],
  })
}

/** Sent from the admin area to the admin's own address, to check the mail setup. */
export function testMail(to: string, ctx: MailContext): Mail {
  const o = { locale: ctx.locale }
  return compose(to, m.mail_test_subject({ app: ctx.app }, o), ctx, {
    title: m.mail_test_title({}, o),
    intro: m.mail_test_body({ app: ctx.app }, o),
    blocks: [],
  })
}

/** How the account signed in, for the new-device mail. */
export type SignInMethod = { kind: "passkey" | "password" | "totp" | "backup" } | { kind: "provider"; name: string }

export interface SignInDetails {
  /** The username, used in the greeting. */
  name: string
  userAgent: string | null
  ip: string | null
  /** City and country, estimated from the IP; null when the platform does not know (Docker). */
  location: string | null
  time: Date
  /** The user's IANA time zone (notification settings); UTC when unknown. */
  timeZone: string | null
  method: SignInMethod
}

/** Sent when an account signs in from a browser it never used before (auth/sign-in-alerts.ts). */
export function newSignInMail(to: string, details: SignInDetails, ctx: MailContext): Mail {
  const o = { locale: ctx.locale }
  const b = { app: ctx.app }
  const unknown = m.mail_signin_unknown({}, o)
  const device = describeDevice(details.userAgent, ctx)
  const system = details.userAgent ? systemOf(details.userAgent) : null
  const systemVersion = details.userAgent ? systemVersionOf(details.userAgent) : null
  const method =
    details.method.kind === "provider"
      ? details.method.name
      : {
          passkey: m.mail_signin_method_passkey({}, o),
          password: m.mail_signin_method_password({}, o),
          totp: m.mail_signin_method_totp({}, o),
          backup: m.mail_signin_method_backup({}, o),
        }[details.method.kind]
  const rows = [
    { label: m.mail_signin_device({}, o), value: device.long ?? unknown },
    { label: m.mail_signin_system({}, o), value: system ? [system, systemVersion].filter(Boolean).join(" ") : unknown },
    ...(details.location ? [{ label: m.mail_signin_location({}, o), value: details.location }] : []),
    { label: m.mail_signin_ip({}, o), value: details.ip ?? unknown, mono: !!details.ip },
    { label: m.mail_signin_time({}, o), value: formatTime(details.time, details.timeZone, ctx.locale) },
    { label: m.mail_signin_method({}, o), value: method },
  ]
  const blocks: Block[] = [
    { kind: "rows", rows, note: details.location ? m.mail_signin_location_note({}, o) : undefined },
    { kind: "text", strong: m.mail_signin_was_you({}, o), text: m.mail_signin_was_you_text({}, o) },
    {
      kind: "alert",
      title: m.mail_signin_not_you({}, o),
      lead: m.mail_signin_not_you_lead({}, o),
      steps: [
        { title: m.mail_signin_step1_title({}, o), text: m.mail_signin_step1_text({}, o) },
        { title: m.mail_signin_step2_title({}, o), text: m.mail_signin_step2_text({}, o) },
        { title: m.mail_signin_step3_title({}, o), text: m.mail_signin_step3_text({}, o) },
      ],
      button: { label: m.mail_signin_button({}, o), url: `${ctx.appUrl}${localePrefix(ctx)}/settings?section=security` },
      note: m.mail_signin_button_note({}, o),
    },
  ]
  return compose(to, m.mail_signin_subject({ ...b, device: device.short ?? unknown }, o), ctx, {
    title: m.mail_signin_title({}, o),
    intro: m.mail_signin_intro({ ...b, name: details.name }, o),
    blocks,
    closing: m.mail_signin_closing({}, o),
  })
}

/** "Chrome 131 on Mac" for the details, "Chrome on Mac" for the subject; null when the user agent says nothing. */
export function describeDevice(userAgent: string | null, ctx: Pick<MailContext, "locale">): { short: string | null; long: string | null } {
  if (!userAgent) return { short: null, long: null }
  const o = { locale: ctx.locale }
  const browser = browserOf(userAgent)
  const version = browserVersionOf(userAgent)
  const system = systemOf(userAgent)
  const names: Record<System, string> = {
    iOS: "iPhone",
    iPadOS: "iPad",
    Android: m.device_android({}, o),
    macOS: "Mac",
    Windows: m.device_windows({}, o),
    Linux: m.device_linux({}, o),
  }
  const machine = system ? names[system] : null
  const join = (name: string | null) => (name && machine ? m.mail_signin_device_value({ browser: name, device: machine }, o) : (name ?? machine))
  return { short: join(browser), long: join(browser && version ? `${browser} ${version}` : browser) }
}

/** The moment in the user's time zone, with the zone's short name ("Do., 17. Dezember 2026, 23:37 MEZ"). */
export function formatTime(time: Date, timeZone: string | null, locale: string): string {
  const options: Intl.DateTimeFormatOptions = {
    weekday: "short",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  }
  const tag = locale === "de" ? "de-CH" : locale
  try {
    return new Intl.DateTimeFormat(tag, { ...options, timeZone: timeZone ?? "UTC" }).format(time)
  } catch {
    return new Intl.DateTimeFormat(tag, { ...options, timeZone: "UTC" }).format(time)
  }
}

function localePrefix(ctx: Pick<MailContext, "locale">): string {
  return ctx.locale === "en" ? "" : `/${ctx.locale}`
}

function compose(to: string, subject: string, ctx: MailContext, body: Pick<MailContent, "title" | "intro" | "blocks" | "closing">): Mail {
  const o = { locale: ctx.locale }
  const { html, text } = renderMail(
    {
      locale: ctx.locale,
      preheader: body.intro,
      ...body,
      footer: {
        tagline: m.mail_tagline({}, o),
        questions: m.mail_footer({ support: SUPPORT_PLACEHOLDER }, o),
        privacy: m.mail_privacy({}, o),
      },
    },
    ctx,
  )
  return { to, subject, text, html }
}
