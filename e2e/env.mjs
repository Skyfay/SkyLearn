// Shared by e2e/server.mjs, playwright.config.ts and the tests. Ports differ from `pnpm dev`
// (5173), so both can run at the same time.
export const APP_PORT = 5174
export const MOCK_OIDC_PORT = 5175
/** Stand-in for a browser push service (Web Push), see e2e/server.mjs. */
export const MOCK_PUSH_PORT = 5176
export const OUTPUT_DIR = "e2e/.output"
export const SKYAUTH_CLIENT_ID = "skylearn-e2e"
export const SKYAUTH_CLIENT_SECRET = "e2e-client-secret"
