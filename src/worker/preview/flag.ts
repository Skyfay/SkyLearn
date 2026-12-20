// Pull request previews (.github/workflows/preview.yml, docs/developer-guide/previews.md).
//
// The preview workflow deploys each pull request as its own Worker with its own empty D1 and sets
// PREVIEW_TEST_LOGIN to "true" there, which adds a "Sign in as test user" button: one click signs
// in an admin with sample progress, so a preview can be tried without registering every time.
//
// The flag is never declared in wrangler.jsonc (a test checks it), so a build for production or
// the test instance cannot carry it, and the Node server of the Docker image drops it
// (src/node/platform.ts). Only the preview workflow adds it to the config it deploys.

export const PREVIEW_LOGIN_VAR = "PREVIEW_TEST_LOGIN"

/** Whether this Worker is a pull request preview with the test sign-in. */
export function previewLoginEnabled(env: object): boolean {
  return (env as Record<string, unknown>)[PREVIEW_LOGIN_VAR] === "true"
}
