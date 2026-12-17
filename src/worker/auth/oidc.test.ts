import { afterEach, describe, expect, it, vi } from "vitest"
import { clientSecretName, oidcProviderStatus, publicOidcProviders, readOidcProviders } from "./oidc"

const env = (vars: Record<string, unknown>) => vars as unknown as Env

describe("OpenID Connect providers", () => {
  afterEach(() => vi.restoreAllMocks())

  it("reads providers from an array or a JSON string, each with its own secret", () => {
    const list = [
      { id: "pocket-id", name: "Pocket ID", issuer: "https://id.example.com/", clientId: "a" },
      { id: "keycloak", name: "Keycloak", discoveryUrl: "https://sso.example.com/realms/x/.well-known/openid-configuration", clientId: "b", scopes: ["email"] },
    ]
    const secrets = { OIDC_CLIENT_SECRET_POCKET_ID: "s1", OIDC_CLIENT_SECRET_KEYCLOAK: "s2" }
    for (const value of [list, JSON.stringify(list)]) {
      const providers = readOidcProviders(env({ OIDC_PROVIDERS: value, ...secrets }))
      expect(providers).toMatchObject([
        { id: "pocket-id", clientSecret: "s1", discoveryUrl: "https://id.example.com/.well-known/openid-configuration", scopes: ["openid", "email", "profile"] },
        { id: "keycloak", clientSecret: "s2", discoveryUrl: "https://sso.example.com/realms/x/.well-known/openid-configuration", scopes: ["openid", "email"] },
      ])
    }
  })

  it("is empty without configuration", () => {
    expect(readOidcProviders(env({}))).toEqual([])
    expect(readOidcProviders(env({ OIDC_PROVIDERS: "" }))).toEqual([])
    expect(readOidcProviders(env({ OIDC_PROVIDERS: [] }))).toEqual([])
  })

  it("leaves out broken entries and providers without a secret", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    vi.spyOn(console, "error").mockImplementation(() => {})
    const base = { name: "X", issuer: "https://id.example.com", clientId: "c" }
    const providers = readOidcProviders(
      env({
        OIDC_PROVIDERS: [
          { ...base, id: "ok" },
          { ...base, id: "ok" }, // twice
          { ...base, id: "Bad_Id" },
          { ...base, id: "credential" }, // Better Auth's own
          { ...base, id: "no-secret" },
          { ...base, id: "plain-http", issuer: "http://id.example.com" },
          { ...base, id: "no-name", name: "" },
          { ...base, id: "no-client", clientId: undefined },
          "not an object",
        ],
        OIDC_CLIENT_SECRET_OK: "s",
        OIDC_CLIENT_SECRET_BAD_ID: "s",
        OIDC_CLIENT_SECRET_CREDENTIAL: "s",
        OIDC_CLIENT_SECRET_PLAIN_HTTP: "s",
        OIDC_CLIENT_SECRET_NO_NAME: "s",
        OIDC_CLIENT_SECRET_NO_CLIENT: "s",
      }),
    )
    expect(providers.map((provider) => provider.id)).toEqual(["ok"])
    expect(readOidcProviders(env({ OIDC_PROVIDERS: "[not json" }))).toEqual([])
  })

  it("accepts plain http only for an issuer on localhost", () => {
    const providers = readOidcProviders(
      env({ OIDC_PROVIDERS: [{ id: "local", name: "Local", issuer: "http://localhost:5175", clientId: "c" }], OIDC_CLIENT_SECRET_LOCAL: "s" }),
    )
    expect(providers[0]?.discoveryUrl).toBe("http://localhost:5175/.well-known/openid-configuration")
  })

  it("serves external icons from this origin and never hands out secrets", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const base = { name: "X", issuer: "https://id.example.com", clientId: "c" }
    const vars = env({
      OIDC_PROVIDERS: [
        { ...base, id: "external", icon: "https://id.example.com/logo.svg" },
        { ...base, id: "local", icon: "/icons/x.svg" },
        { ...base, id: "script", icon: "javascript:alert(1)" },
        { ...base, id: "none" },
      ],
      OIDC_CLIENT_SECRET_EXTERNAL: "s",
      OIDC_CLIENT_SECRET_LOCAL: "s",
      OIDC_CLIENT_SECRET_SCRIPT: "s",
      OIDC_CLIENT_SECRET_NONE: "s",
    })
    expect(publicOidcProviders(vars)).toEqual([
      { id: "external", name: "X", iconUrl: "/api/oidc/external/icon" },
      { id: "local", name: "X", iconUrl: "/icons/x.svg" },
      { id: "script", name: "X", iconUrl: null },
      { id: "none", name: "X", iconUrl: null },
    ])
  })

  it("names the secret after the id", () => {
    expect(clientSecretName("pocket-id")).toBe("OIDC_CLIENT_SECRET_POCKET_ID")
  })

  it("tells the admin area which entries work, without the secrets", () => {
    vi.spyOn(console, "warn").mockImplementation(() => {})
    const list = [
      { id: "pocket-id", name: "Pocket ID", issuer: "https://id.example.com/", clientId: "a" },
      { id: "keycloak", name: "Keycloak", issuer: "https://sso.example.com/", clientId: "b" },
      { id: "Broken!", name: "Broken" },
    ]
    const status = oidcProviderStatus(env({ OIDC_PROVIDERS: list, OIDC_CLIENT_SECRET_POCKET_ID: "s1" }))
    expect(status).toEqual([
      { id: "pocket-id", name: "Pocket ID", state: "ok" },
      { id: "keycloak", name: "Keycloak", state: "secret_missing" },
      { id: "Broken!", name: "Broken", state: "invalid" },
    ])
    expect(JSON.stringify(status)).not.toContain("s1")
  })
})
