import { toApiError, type ApiError } from "./api"
import { authClient } from "./auth-client"
import { m } from "@/paraglide/messages.js"
import { localizeHref } from "@/paraglide/runtime.js"

/**
 * Better Auth's OAuth callback reports failures as ?error=<code>. "No account" and "an account
 * with this email exists but is not linked" get the same text, so SkyAuth cannot be used to find
 * out which addresses have an account.
 */
export function skyAuthErrorMessage(code: string | undefined): string | null {
  if (!code) return null
  if (code === "account_not_linked" || code === "signup_disabled") return m.error_skyauth_not_linked()
  if (code === "account_already_linked_to_different_user") return m.error_skyauth_taken()
  if (code === "banned") return m.error_banned()
  return m.error_skyauth()
}

/** Sends the browser to SkyAuth (Pocket ID); it comes back through /api/auth/callback/skyauth. */
export async function startSkyAuth(target: string): Promise<ApiError | null> {
  const { error } = await authClient.signIn.social({
    provider: "skyauth",
    callbackURL: localizeHref(target),
    errorCallbackURL: localizeHref("/login"),
  })
  return toApiError(error)
}

/** Links SkyAuth to the signed-in account; comes back to the settings page. */
export async function linkSkyAuth(): Promise<ApiError | null> {
  const { error } = await authClient.linkSocial({
    provider: "skyauth",
    callbackURL: localizeHref("/settings"),
    errorCallbackURL: localizeHref("/settings"),
  })
  return toApiError(error)
}
