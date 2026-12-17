import { APP_COMMIT, APP_VERSION } from "@shared/build-info"
import { oidcProviderStatus } from "../auth/oidc"
import { registrationOpen } from "../db/accounts"
import { countProviderLinks, countPushSubscriptions, latestMigration } from "../db/admin"
import type { PrismaClient } from "../db/client"
import { MailConfigError, mailProviderId, readMailConfig, type MailEnv } from "../mail/config"
import { pushConfigured } from "../notifications/channels/push-endpoint"

// What the admin area shows about the instance's configuration. These settings come from the
// Worker's vars and secrets (wrangler.jsonc, the Cloudflare dashboard), so the admin area only shows
// them; changing one means setting the variable and deploying again. Secrets are never sent, only
// whether they are set.

export async function instanceStatus(env: Env, prisma: PrismaClient) {
  const vars = env as unknown as Record<string, unknown>
  const [open, links, subscriptions, migration] = await Promise.all([
    registrationOpen(env),
    countProviderLinks(prisma),
    countPushSubscriptions(prisma),
    latestMigration(env.DB),
  ])

  let mail: { provider: string; from: string | null; replyTo: string | null; error: string | null }
  try {
    const config = readMailConfig(env as unknown as MailEnv)
    mail = config.provider === "none" ? { provider: "none", from: null, replyTo: null, error: null } : { provider: config.provider, from: config.from, replyTo: config.replyTo, error: null }
  } catch (error) {
    let provider = "?"
    try {
      provider = mailProviderId(env as unknown as MailEnv)
    } catch {
      // the provider itself is the problem
    }
    mail = { provider, from: null, replyTo: null, error: error instanceof MailConfigError ? error.message : "invalid" }
  }

  const turnstileOn = vars.TURNSTILE_ENABLED === "true"
  return {
    registration: { enabled: vars.REGISTRATION_ENABLED !== "false", open },
    mail,
    signIn: {
      providers: oidcProviderStatus(env).map((provider) => ({ ...provider, linked: links[provider.id] ?? 0 })),
    },
    turnstile: { enabled: turnstileOn, configured: !turnstileOn || (!!vars.TURNSTILE_SITE_KEY && !!vars.TURNSTILE_SECRET_KEY) },
    push: { configured: pushConfigured(env), subscriptions },
    admins: { fallbackIds: String(vars.ADMIN_USER_IDS ?? "").split(",").filter((id) => id.trim()).length },
    version: { app: APP_VERSION, commit: APP_COMMIT, migration },
    appUrl: env.APP_URL,
  }
}

export type InstanceStatus = Awaited<ReturnType<typeof instanceStatus>>
