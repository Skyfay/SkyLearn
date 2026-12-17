// Shared by e2e/server.mjs, playwright.config.ts and the tests. Ports differ from `pnpm dev`
// (5173), so both can run at the same time; SKYLEARN_E2E_PORT moves them, e.g. for a second
// checkout running its tests at the same time.
export const APP_PORT = Number(process.env.SKYLEARN_E2E_PORT) || 5174
export const MOCK_OIDC_PORT = APP_PORT + 1
/** Stand-in for a browser push service (Web Push), see e2e/server.mjs. */
export const MOCK_PUSH_PORT = APP_PORT + 2
export const OUTPUT_DIR = "e2e/.output"
/** Two OpenID Connect providers, both served by the stand-in in e2e/server.mjs (one issuer, two clients). */
export const OIDC_CLIENTS = [
  { id: "test-id", name: "Test ID", clientId: "skylearn-e2e", clientSecret: "e2e-client-secret" },
  { id: "other-id", name: "Other ID", clientId: "skylearn-e2e-other", clientSecret: "e2e-other-secret" },
]
