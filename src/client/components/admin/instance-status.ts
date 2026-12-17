import { BellIcon, KeyRoundIcon, MailIcon, ShieldCheckIcon, UserPlusIcon, type LucideIcon } from "lucide-react"
import type { Tone } from "@/components/admin/common"
import type { InstanceStatus } from "@/lib/admin"
import { m } from "@/paraglide/messages.js"

export interface StatusItem {
  id: "registration" | "mail" | "signin" | "turnstile" | "push"
  icon: LucideIcon
  label: string
  value: string
  tone: Tone
  detail: string
  /** The Worker variable behind it, shown so the operator knows where to change it. */
  variable: string
}

const MAIL_NAMES: Record<string, string> = { cloudflare: "Cloudflare", smtp: "SMTP", resend: "Resend", postmark: "Postmark", brevo: "Brevo" }

export function mailProviderLabel(provider: string): string {
  return provider === "none" ? m.admin_mail_none() : (MAIL_NAMES[provider] ?? provider)
}

/** The five figures of the instance's setup that the overview and the instance page show. */
export function statusItems(status: InstanceStatus): StatusItem[] {
  const providers = status.signIn.providers
  const working = providers.filter((p) => p.state === "ok")
  const ways = [m.admin_method_passkey(), m.admin_method_password(), ...(status.mail.provider !== "none" ? [m.admin_method_email_code()] : []), ...working.map((p) => p.name ?? p.id)]
  return [
    {
      id: "registration",
      icon: UserPlusIcon,
      label: m.admin_status_registration(),
      value: status.registration.open ? m.admin_registration_open() : m.admin_registration_closed(),
      tone: status.registration.open ? "ok" : "brand",
      detail: status.registration.enabled ? m.admin_registration_open_text() : status.registration.open ? m.admin_registration_first_text() : m.admin_registration_closed_text(),
      variable: `REGISTRATION_ENABLED = ${status.registration.enabled ? "true" : "false"}`,
    },
    {
      id: "mail",
      icon: MailIcon,
      label: m.admin_status_mail(),
      value: status.mail.error ? m.admin_status_broken() : mailProviderLabel(status.mail.provider),
      tone: status.mail.error ? "bad" : status.mail.provider === "none" ? "muted" : "ok",
      detail: status.mail.error ?? (status.mail.from ? m.admin_mail_from({ address: status.mail.from }) : m.admin_mail_none_text()),
      variable: `MAIL_PROVIDER = ${status.mail.provider}`,
    },
    {
      id: "signin",
      icon: KeyRoundIcon,
      label: m.admin_status_signin(),
      value: providers.some((p) => p.state !== "ok") ? m.admin_status_check() : m.admin_signin_ways({ count: ways.length }),
      tone: providers.some((p) => p.state !== "ok") ? "bad" : "brand",
      detail: ways.join(", "),
      variable: `OIDC_PROVIDERS = ${providers.map((p) => p.id).join(", ") || "[]"}`,
    },
    {
      id: "turnstile",
      icon: ShieldCheckIcon,
      label: m.admin_status_turnstile(),
      value: !status.turnstile.configured ? m.admin_status_broken() : status.turnstile.enabled ? m.admin_on() : m.admin_off(),
      tone: !status.turnstile.configured ? "bad" : status.turnstile.enabled ? "ok" : "muted",
      detail: status.turnstile.enabled ? m.admin_turnstile_on_text() : m.admin_turnstile_off_text(),
      variable: `TURNSTILE_ENABLED = ${status.turnstile.enabled ? "true" : "false"}`,
    },
    {
      id: "push",
      icon: BellIcon,
      label: m.admin_status_push(),
      value: status.push.configured ? m.admin_push_ready() : m.admin_push_off(),
      tone: status.push.configured ? "ok" : "muted",
      detail: status.push.configured ? m.admin_push_devices({ count: status.push.subscriptions }) : m.admin_push_off_text(),
      variable: "VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY",
    },
  ]
}
