import { readInstance, type Instance } from "@shared/instance"
import type { PrismaClient } from "../db/client"
import { legalLinks, legalLocales } from "../db/legal"
import type { Locale } from "../../client/paraglide/runtime.js"
import type { MailBrand } from "./layout"

/** The built-in mark as a PNG (60 × 60, shown at 30 px); mail clients do not show SVG. */
export const MAIL_LOGO_PATH = "/icons/mail-logo.png"

/** What every template needs: the language and the instance it writes for. */
export interface MailContext extends MailBrand {
  locale: Locale
}

/**
 * The header logo for mails: the built-in PNG, an operator's logo only if it is a raster image
 * (an SVG logo would not show in Gmail or Outlook, so the name stands alone then).
 */
export function mailLogoUrl(instance: Pick<Instance, "logoUrl">, origin: string): string | null {
  const logo = instance.logoUrl
  if (!logo) return `${origin}${MAIL_LOGO_PATH}`
  if (!/\.(png|jpe?g|gif)([?#]|$)/i.test(logo)) return null
  return logo.startsWith("/") ? `${origin}${logo}` : logo
}

export async function mailContext(env: Env, prisma: PrismaClient, locale: Locale): Promise<MailContext> {
  const instance = readInstance(env as unknown as Record<string, unknown>)
  const origin = new URL(env.APP_URL).origin
  let privacyUrl = instance.privacyUrl
  if (!privacyUrl) {
    const [pages, links] = await Promise.all([legalLocales(prisma), legalLinks(prisma)]).catch(() => [null, null] as const)
    if (pages?.privacy.length || links?.some((link) => link.kind === "privacy")) {
      privacyUrl = `${origin}${locale === "en" ? "" : `/${locale}`}/privacy`
    }
  }
  return {
    locale,
    app: instance.name,
    appUrl: origin,
    logoUrl: mailLogoUrl(instance, origin),
    accent: instance.accent,
    accentForeground: instance.accentForeground,
    support: instance.supportEmail,
    privacyUrl: privacyUrl && privacyUrl.startsWith("/") ? `${origin}${privacyUrl}` : privacyUrl,
  }
}
