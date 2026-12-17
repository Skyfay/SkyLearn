import type { Page } from "@playwright/test"
import { MOCK_OIDC_PORT } from "./env.mjs"
import { expect, registerWithPasskey, settingsSection, signOut, test } from "./fixtures"

// SkyAuth is Pocket ID in production; e2e/server.mjs runs a small OpenID Connect stand-in whose
// sign-in page lets the test choose the Pocket ID user id (sub) and email.

const NOT_LINKED = "No SkyLearn account is linked to this SkyAuth account."

async function atSkyAuth(page: Page, sub: string, email: string) {
  await page.waitForURL(`http://localhost:${MOCK_OIDC_PORT}/authorize**`)
  await page.getByLabel("User id").fill(sub)
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByRole("button", { name: "Sign in" }).click()
}

async function continueWithSkyAuth(page: Page, sub: string, email: string) {
  await page.goto("/login")
  await page.getByRole("button", { name: "Continue with SkyAuth" }).click()
  await atSkyAuth(page, sub, email)
}

async function link(page: Page, sub: string, email: string) {
  await page.goto("/settings?section=security")
  await settingsSection(page, "SkyAuth").getByRole("button", { name: "Link", exact: true }).click()
  await atSkyAuth(page, sub, email)
  await page.waitForURL(/\/settings/)
}

test("SkyAuth never creates an account", async ({ page, uid }) => {
  await continueWithSkyAuth(page, `sub-${uid()}`, `new-${uid()}@example.com`)
  await page.waitForURL(/\/login/)
  expect(new URL(page.url()).searchParams.get("error")).toBe("skyauth_not_linked")
  await expect(page.getByText(NOT_LINKED)).toBeVisible()
  // Still signed out (the overview is open to guests, the settings are not).
  await page.goto("/settings")
  await page.waitForURL(/\/login/)
})

test("link SkyAuth, sign in with it, unlink it", async ({ page, uid }) => {
  const account = await registerWithPasskey(page, uid())
  const sub = `sub-${uid()}`
  await link(page, sub, account.email)
  await expect(settingsSection(page, "SkyAuth").getByText("Active")).toBeVisible()

  // Sign-in finds the account by the Pocket ID user id, even after the email there changed.
  await signOut(page)
  await continueWithSkyAuth(page, sub, `changed-${uid()}@example.com`)
  await page.waitForURL(/\/dashboard/)

  await page.goto("/settings?section=security")
  await settingsSection(page, "SkyAuth").getByRole("button", { name: "Unlink" }).click()
  await expect(settingsSection(page, "SkyAuth").getByRole("button", { name: "Link", exact: true })).toBeVisible()
  await signOut(page)
  await continueWithSkyAuth(page, sub, account.email)
  await page.waitForURL(/\/login/)
  await expect(page.getByText(NOT_LINKED)).toBeVisible()
})

test("a Pocket ID user with someone else's email gets no access", async ({ page, uid }) => {
  const victim = await registerWithPasskey(page, uid())
  await signOut(page)
  // The attacker set the victim's address as their own Pocket ID email.
  await continueWithSkyAuth(page, `attacker-${uid()}`, victim.email)
  await page.waitForURL(/\/login/)
  // Same answer as for an address without an account (see "SkyAuth never creates an account").
  expect(new URL(page.url()).searchParams.get("error")).toBe("skyauth_not_linked")
  await expect(page.getByText(NOT_LINKED)).toBeVisible()
  await page.goto("/settings")
  await page.waitForURL(/\/login/)
})

test("one SkyAuth account links to one SkyLearn account only", async ({ page, newDevice, uid }) => {
  const first = await registerWithPasskey(page, uid())
  const sub = `shared-${uid()}`
  await link(page, sub, first.email)

  const other = await newDevice()
  await registerWithPasskey(other, uid())
  await link(other, sub, first.email)
  await expect(other.getByText("This SkyAuth account is already linked to another SkyLearn account.")).toBeVisible()
  await expect(settingsSection(other, "SkyAuth").getByRole("button", { name: "Link", exact: true })).toBeVisible()
})
