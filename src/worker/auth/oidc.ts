import { OIDC_PROVIDER_ID, RESERVED_PROVIDER_IDS, type OidcProviderInfo } from "@shared/oidc"

// The OpenID Connect providers of this instance. The operator lists them in OIDC_PROVIDERS (a JSON
// array, as a wrangler.jsonc value or a string) and sets each client secret as its own Worker
// secret, OIDC_CLIENT_SECRET_<ID> (the id in capitals, dashes as underscores). A provider without
// its secret, or with a broken entry, is left out and logged; with none the sign-in shows no
// provider buttons. See docs/self-hosting/oidc.md.

export interface OidcProvider extends OidcProviderInfo {
  discoveryUrl: string
  clientId: string
  clientSecret: string
  scopes: string[]
  /** The icon as configured (https URL or a path on this origin), served through iconUrl. */
  icon: string | null
}

const DEFAULT_SCOPES = ["openid", "email", "profile"]
const MAX_PROVIDERS = 8

/** Name of the Worker secret that holds a provider's client secret. */
export function clientSecretName(id: string): string {
  return `OIDC_CLIENT_SECRET_${id.toUpperCase().replaceAll("-", "_")}`
}

/** Where the SPA loads a provider's icon (img-src allows only this origin, see public/_headers). */
export function iconPath(id: string): string {
  return `/api/oidc/${id}/icon`
}

function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null
}

function httpsUrl(value: unknown, allowLocal: boolean): string | null {
  const raw = text(value)
  if (!raw) return null
  try {
    const url = new URL(raw)
    if (url.protocol === "https:" || (allowLocal && url.protocol === "http:" && isLocalHost(url.hostname))) return url.toString()
  } catch {
    // not a URL
  }
  return null
}

function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]"
}

function parseList(value: unknown): unknown[] {
  if (Array.isArray(value)) return value
  const raw = text(value)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed
  } catch {
    // reported below
  }
  console.error("OIDC_PROVIDERS is not a JSON array; no OpenID Connect provider is offered")
  return []
}

const warned = new Set<string>()
function warn(message: string) {
  // Once per isolate, not on every request.
  if (warned.has(message)) return
  warned.add(message)
  console.warn(message)
}

/**
 * The usable providers, in the order the operator listed them. Plain http is accepted only for
 * issuers on localhost (development, the e2e stand-in).
 */
export function readOidcProviders(env: Env): OidcProvider[] {
  const vars = env as unknown as Record<string, unknown>
  const providers: OidcProvider[] = []
  for (const [index, entry] of parseList(vars.OIDC_PROVIDERS).entries()) {
    const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>
    const id = text(item.id)
    const where = `OIDC_PROVIDERS[${index}]${id ? ` (${id})` : ""}`
    if (!id || !OIDC_PROVIDER_ID.test(id) || RESERVED_PROVIDER_IDS.includes(id)) {
      warn(`${where}: "id" must be lowercase letters, digits and dashes (1 to 32 characters) and not ${RESERVED_PROVIDER_IDS.join(", ")}`)
      continue
    }
    if (providers.some((provider) => provider.id === id)) {
      warn(`${where}: the id is used twice`)
      continue
    }
    const name = text(item.name)?.slice(0, 40)
    const clientId = text(item.clientId)
    const issuer = httpsUrl(item.issuer, true)
    const discoveryUrl =
      httpsUrl(item.discoveryUrl, true) ?? (issuer ? `${issuer.replace(/\/$/, "")}/.well-known/openid-configuration` : null)
    if (!name || !clientId || !discoveryUrl) {
      warn(`${where}: "name", "clientId" and an https "issuer" (or "discoveryUrl") are required`)
      continue
    }
    const clientSecret = text(vars[clientSecretName(id)])
    if (!clientSecret) {
      warn(`${where}: the secret ${clientSecretName(id)} is not set`)
      continue
    }
    const scopes = Array.isArray(item.scopes) ? item.scopes.filter((scope): scope is string => typeof scope === "string" && !!scope.trim()) : []
    const icon = text(item.icon)
    const iconOk = !!icon && (httpsUrl(icon, false) !== null || (icon.startsWith("/") && !icon.startsWith("//")))
    if (icon && !iconOk) warn(`${where}: "icon" must be an https URL or a path on this origin; the key icon is shown instead`)
    providers.push({
      id,
      name,
      clientId,
      clientSecret,
      discoveryUrl,
      scopes: scopes.length ? [...new Set(["openid", ...scopes])] : DEFAULT_SCOPES,
      icon: iconOk ? icon : null,
      iconUrl: iconOk ? (icon!.startsWith("/") ? icon! : iconPath(id)) : null,
    })
    if (providers.length === MAX_PROVIDERS) break
  }
  return providers
}

/** What /api/config tells the SPA. */
export function publicOidcProviders(env: Env): OidcProviderInfo[] {
  return readOidcProviders(env).map(({ id, name, iconUrl }) => ({ id, name, iconUrl }))
}

export interface OidcProviderStatus {
  id: string
  name: string | null
  /** ok: offered at sign-in; secret_missing: OIDC_CLIENT_SECRET_<ID> not set; invalid: the entry is broken. */
  state: "ok" | "secret_missing" | "invalid"
}

/** Every entry of OIDC_PROVIDERS and whether it works, for the admin area. Never the secret itself. */
export function oidcProviderStatus(env: Env): OidcProviderStatus[] {
  const vars = env as unknown as Record<string, unknown>
  const usable = new Set(readOidcProviders(env).map((provider) => provider.id))
  return parseList(vars.OIDC_PROVIDERS)
    .slice(0, MAX_PROVIDERS * 2)
    .map((entry) => {
      const item = (entry && typeof entry === "object" ? entry : {}) as Record<string, unknown>
      const id = text(item.id)?.slice(0, 40) ?? "?"
      const name = text(item.name)?.slice(0, 40) ?? null
      const state = usable.has(id) ? "ok" : OIDC_PROVIDER_ID.test(id) && !text(vars[clientSecretName(id)]) ? "secret_missing" : "invalid"
      return { id, name, state }
    })
}
