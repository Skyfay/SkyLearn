import { m } from "@/paraglide/messages.js"
import type { ApiError } from "./api"
import { brand } from "@/lib/instance"

// Error codes from the Worker (Better Auth and SkyLearn's own) as messages for people.
export function errorMessage(error: ApiError | null | undefined): string | null {
  if (!error) return null
  switch (error.code) {
    case "NETWORK_ERROR":
      return m.error_network(brand)
    case "REGISTRATION_CLOSED":
      return m.error_registration_closed()
    case "TOO_MANY_ATTEMPTS":
      // The email-code plugin uses this code (403) for a code that took three wrong entries.
      if (error.status === 403) return m.error_code_attempts()
      return error.retryAfter ? m.error_too_many({ seconds: error.retryAfter }) : m.error_too_many_later()
    case "TOO_MANY_REQUESTS":
    case "TOO_MANY_CODES":
    case "CODE_COOLDOWN":
      return error.retryAfter ? m.error_too_many({ seconds: error.retryAfter }) : m.error_too_many_later()
    case "MISSING_RESPONSE":
    case "VERIFICATION_FAILED":
      return m.error_captcha()
    case "INVALID_EMAIL_OR_PASSWORD":
    case "INVALID_PASSWORD":
      return m.error_invalid_credentials()
    case "INVALID_OTP":
    case "INVALID_CODE":
    case "INVALID_TWO_FACTOR_COOKIE":
      return m.error_invalid_code()
    case "OTP_EXPIRED":
    case "OTP_HAS_EXPIRED":
      return m.error_code_expired()
    case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE":
      return m.error_code_attempts()
    case "INVALID_EMAIL":
      return m.error_invalid_email()
    case "EMAIL_IN_USE":
      return m.error_email_in_use()
    case "INVALID_RECOVERY_CODE":
      return m.error_invalid_recovery()
    case "PASSWORD_TOO_SHORT":
      return m.error_password_short()
    case "PASSWORD_TOO_LONG":
      return m.error_password_long()
    case "PASSWORD_COMPROMISED":
      return m.error_password_compromised()
    case "LAST_ADMIN":
      return m.error_last_admin()
    case "USERNAME_TAKEN":
      return m.username_taken()
    case "USERNAME_TOO_SHORT":
      return m.username_too_short()
    case "USERNAME_TOO_LONG":
      return m.username_too_long()
    case "USERNAME_INVALID_CHARACTERS":
      return m.username_invalid_characters()
    case "USERNAME_RESERVED":
      return m.username_reserved(brand)
    case "SIGN_IN_METHOD_REQUIRED":
      return m.error_method_required()
    case "USERNAME_REQUIRED":
      return m.error_username_required()
    case "LAST_SIGN_IN_METHOD":
      return m.error_last_method()
    case "BANNED_USER":
      return m.error_banned()
    case "CREDENTIALS_CHANGED":
      return m.error_credentials_changed()
    case "INVALID_PASSKEY_NAME":
      return m.error_passkey_name()
    default:
      if (error.status === 429) return m.error_too_many_later()
      return m.error_generic()
  }
}

/** Errors that mean "sign in again" rather than "something failed". */
export function needsReauth(error: ApiError | null | undefined): boolean {
  return error?.code === "SESSION_NOT_FRESH"
}

/** WebAuthn errors (cancel, timeout) come from the browser, not the server. */
export function passkeyErrorMessage(error: { code?: string; message?: string; status?: number } | null | undefined): string {
  const text = `${error?.code ?? ""} ${error?.message ?? ""}`
  if (error?.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return m.error_passkey_registered()
  if (/NotAllowed|cancel|abort|timed out/i.test(text)) return m.error_passkey_cancelled()
  if (error?.code === "SESSION_NOT_FRESH") return m.reauth_text()
  if (error?.code === "INVALID_PASSKEY_NAME") return m.error_passkey_name()
  if (error?.code === "BANNED_USER") return m.error_banned()
  return m.error_passkey()
}
