import { toApiError, type ApiError } from "./api"
import { authClient } from "./auth-client"
import { brand, instance } from "@/lib/instance"
import { m } from "@/paraglide/messages.js"
import { localizeHref } from "@/paraglide/runtime.js"
import { providerName } from "@shared/oidc"

/** The OpenID Connect providers this instance offers (written into index.html by the Worker). */
export const oidcProviders = instance.oidcProviders

/** Display name of a linked provider, also of one the operator has removed since. */
export function oidcProviderName(id: string): string {
  return providerName(oidcProviders, id)
}

/** Better Auth's OAuth callback reports failures as ?error=<code>. */
export function oidcErrorMessage(code: string | undefined): string | null {
  if (!code) return null
  // The Worker turns "account_not_linked" and "signup_disabled" into this one code (src/worker/app.ts).
  if (code === "provider_not_linked") return m.error_provider_not_linked(brand)
  if (code === "account_already_linked_to_different_user") return m.error_provider_taken(brand)
  if (code === "banned") return m.error_banned()
  return m.error_provider()
}

/** Sends the browser to the provider; it comes back through /api/auth/callback/<id>. */
export async function startOidc(providerId: string, target: string): Promise<ApiError | null> {
  const { error } = await authClient.signIn.social({
    provider: providerId,
    callbackURL: localizeHref(target),
    errorCallbackURL: localizeHref("/login"),
  })
  return toApiError(error)
}

/** Links a provider to the signed-in account; comes back to the settings page. */
export async function linkOidc(providerId: string): Promise<ApiError | null> {
  const { error } = await authClient.linkSocial({
    provider: providerId,
    callbackURL: localizeHref("/settings?section=security"),
    errorCallbackURL: localizeHref("/settings?section=security"),
  })
  return toApiError(error)
}
