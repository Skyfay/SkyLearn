// Shared by e2e/server.mjs, playwright.config.ts and the tests. Ports differ from `pnpm dev`
// (5173), so both can run at the same time; SKYLEARN_E2E_PORT moves them, e.g. for a second
// checkout running its tests at the same time.
export const APP_PORT = Number(process.env.SKYLEARN_E2E_PORT) || 5174
export const MOCK_OIDC_PORT = APP_PORT + 1
/** Stand-in for a browser push service (Web Push), see e2e/server.mjs. */
export const MOCK_PUSH_PORT = APP_PORT + 2
/** Stand-in for mail services: an SMTP server and a Resend-style HTTP API that keep every mail. */
export const MOCK_SMTP_PORT = APP_PORT + 3
export const MOCK_MAIL_PORT = APP_PORT + 4
/** The API key the HTTP stand-in expects (MAIL_API_KEY of the "resend" instance). */
export const MOCK_MAIL_API_KEY = "e2e-mail-api-key"
/**
 * More instances of the same build, each with another mail provider (the main one uses Cloudflare's
 * send_email binding, which only logs locally). Each has its own port and its own D1.
 */
export const MAIL_INSTANCES = {
  smtp: { port: APP_PORT + 5 },
  resend: { port: APP_PORT + 6 },
  none: { port: APP_PORT + 7 },
}
export const OUTPUT_DIR = "e2e/.output"
/**
 * What the tests run against: "worker" (default) the Worker build in workerd; "node" the Node server
 * of the Docker image (pnpm build:server) as a process; "docker" that server in the image
 * SKYLEARN_E2E_IMAGE (default skylearn:e2e, built here unless SKYLEARN_E2E_IMAGE is set).
 */
export const TARGET = process.env.SKYLEARN_E2E_TARGET || "worker"
if (!["worker", "node", "docker"].includes(TARGET)) throw new Error(`SKYLEARN_E2E_TARGET must be worker, node or docker, not ${TARGET}`)
/** Two OpenID Connect providers, both served by the stand-in in e2e/server.mjs (one issuer, two clients). */
export const OIDC_CLIENTS = [
  { id: "test-id", name: "Test ID", clientId: "skylearn-e2e", clientSecret: "e2e-client-secret" },
  { id: "other-id", name: "Other ID", clientId: "skylearn-e2e-other", clientSecret: "e2e-other-secret" },
]
