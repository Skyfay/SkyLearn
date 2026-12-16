import { startRegistration, WebAuthnError, type PublicKeyCredentialCreationOptionsJSON } from "@simplewebauthn/browser"
import { apiFetch, type ApiResult } from "./api"

// Passkey registration without the Better Auth client helper, because that helper cannot send
// `replacePassword`: the Worker needs it as proof that the warning dialog was confirmed.
export async function registerPasskey(opts: { name?: string; replacePassword?: boolean } = {}): Promise<ApiResult<unknown>> {
  const query = opts.name ? `?name=${encodeURIComponent(opts.name)}` : ""
  const options = await apiFetch<PublicKeyCredentialCreationOptionsJSON>(`/api/auth/passkey/generate-register-options${query}`)
  if (options.error) return options

  let response
  try {
    response = await startRegistration({ optionsJSON: options.data })
  } catch (error) {
    const code = error instanceof WebAuthnError ? error.code : "AUTH_CANCELLED"
    return { data: null, error: { status: 400, code, message: error instanceof Error ? error.message : undefined } }
  }

  // clientExtensionResults is not part of the verified response.
  const { clientExtensionResults: _ignored, ...body } = response
  return apiFetch("/api/auth/passkey/verify-registration", {
    body: {
      response: body,
      ...(opts.name ? { name: opts.name } : {}),
      ...(opts.replacePassword ? { replacePassword: true } : {}),
    },
  })
}
