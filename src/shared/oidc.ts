// Sign-in with OpenID Connect providers that the operator configures (OIDC_PROVIDERS, see
// src/worker/auth/oidc.ts and docs/self-hosting/oidc.md). What the SPA learns about them.

/** One provider as /api/config lists it: no issuer, client id or secret. */
export interface OidcProviderInfo {
  /** Stable id: the callback path (/api/auth/callback/<id>) and the provider id of linked accounts. */
  id: string
  /** Shown on the buttons ("Continue with <name>") and in the settings. */
  name: string
  /** URL of the provider's icon on this origin, or null for the built-in key icon. */
  iconUrl: string | null
}

/** Lowercase letters, digits and dashes; it becomes part of the redirect URI. */
export const OIDC_PROVIDER_ID = /^[a-z0-9](?:[a-z0-9-]{0,30}[a-z0-9])?$/

/** Provider ids Better Auth uses itself, so an OIDC provider may not take them. */
export const RESERVED_PROVIDER_IDS = ["credential", "email", "email-otp", "passkey", "two-factor"]

/** Display name for a linked provider; falls back to the id when the operator removed it since. */
export function providerName(providers: readonly OidcProviderInfo[], id: string): string {
  return providers.find((provider) => provider.id === id)?.name ?? id
}
