import { toApiError, type ApiError } from "./api"
import { authClient } from "./auth-client"
import { m } from "@/paraglide/messages.js"
import { localizeHref } from "@/paraglide/runtime.js"
import { brand } from "@/lib/instance"

/** Better Auth's OAuth callback reports failures as ?error=<code>. */
export function skyAuthErrorMessage(code: string | undefined): string | null {
  if (!code) return null
  // The Worker turns "account_not_linked" and "signup_disabled" into this one code (src/worker/app.ts).
  if (code === "skyauth_not_linked") return m.error_skyauth_not_linked(brand)
  if (code === "account_already_linked_to_different_user") return m.error_skyauth_taken(brand)
  if (code === "banned") return m.error_banned()
  return m.error_skyauth(brand)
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
    callbackURL: localizeHref("/settings?section=security"),
    errorCallbackURL: localizeHref("/settings?section=security"),
  })
  return toApiError(error)
}
