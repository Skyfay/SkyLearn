import type { Page } from "@playwright/test"
import { MOCK_OIDC_PORT } from "./env.mjs"
import { expect, mailsTo, nextMail, registerWithPasskey, settingsSection, signOut, test } from "./fixtures"

// e2e/server.mjs configures two OpenID Connect providers, "Test ID" and "Other ID", both served by
// a small stand-in whose sign-in page lets the test choose the provider's user id (sub) and email.

const NOT_LINKED = "No SkyLearn account is linked to this sign-in."

async function atProvider(page: Page, sub: string, email: string) {
  await page.waitForURL(`http://localhost:${MOCK_OIDC_PORT}/authorize**`)
  await page.getByLabel("User id").fill(sub)
  await page.getByLabel("Email", { exact: true }).fill(email)
  await page.getByRole("button", { name: "Sign in" }).click()
}

async function continueWith(page: Page, provider: string, sub: string, email: string) {
  await page.goto("/login")
  await page.getByRole("button", { name: `Continue with ${provider}` }).click()
  await atProvider(page, sub, email)
}

async function link(page: Page, provider: string, sub: string, email: string) {
  await page.goto("/settings?section=security")
  await settingsSection(page, provider).getByRole("button", { name: "Link", exact: true }).click()
  await atProvider(page, sub, email)
  await page.waitForURL(/\/settings/)
}

test("the sign-in offers every configured provider", async ({ page }) => {
  await page.goto("/login")
  await expect(page.getByRole("button", { name: "Continue with Test ID" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Continue with Other ID" })).toBeVisible()
})

test("a provider never creates an account", async ({ page, uid }) => {
  await continueWith(page, "Test ID", `sub-${uid()}`, `new-${uid()}@example.com`)
  await page.waitForURL(/\/login/)
  expect(new URL(page.url()).searchParams.get("error")).toBe("provider_not_linked")
  await expect(page.getByText(NOT_LINKED)).toBeVisible()
  // Still signed out (the overview is open to guests, the settings are not).
  await page.goto("/settings")
  await page.waitForURL(/\/login/)
})

test("link a provider, sign in with it, unlink it", async ({ page, uid }) => {
  const account = await registerWithPasskey(page, uid())
  const sub = `sub-${uid()}`
  await link(page, "Test ID", sub, account.email)
  await expect(settingsSection(page, "Test ID").getByText("Active")).toBeVisible()

  // Sign-in finds the account by the provider's user id, even after the email there changed.
  await signOut(page)
  await continueWith(page, "Test ID", sub, `changed-${uid()}@example.com`)
  await page.waitForURL(/\/dashboard/)

  await page.goto("/settings?section=security")
  await settingsSection(page, "Test ID").getByRole("button", { name: "Unlink" }).click()
  await expect(settingsSection(page, "Test ID").getByRole("button", { name: "Link", exact: true })).toBeVisible()
  await signOut(page)
  await continueWith(page, "Test ID", sub, account.email)
  await page.waitForURL(/\/login/)
  await expect(page.getByText(NOT_LINKED)).toBeVisible()
})

test("a provider sign-in from a new browser mails the owner once", async ({ page, newDevice, uid }) => {
  const account = await registerWithPasskey(page, uid())
  const sub = `sub-${uid()}`
  await link(page, "Test ID", sub, account.email)
  const known = (await mailsTo(account.email)).length
  const laptop = await newDevice()
  await continueWith(laptop, "Test ID", sub, account.email)
  await laptop.waitForURL(/\/dashboard/)
  const mail = await nextMail(account.email, known)
  expect(mail).toContain("New sign-in from a new device")
  expect(mail).toMatch(/Signed in with\s+Test ID/)
  // The device cookie came with the provider's redirect: the same browser is known now.
  await signOut(laptop)
  await continueWith(laptop, "Test ID", sub, account.email)
  await laptop.waitForURL(/\/dashboard/)
  await laptop.waitForTimeout(1000)
  expect(await mailsTo(account.email)).toHaveLength(known + 1)
})

test("a link belongs to one provider", async ({ page, uid }) => {
  const account = await registerWithPasskey(page, uid())
  const sub = `sub-${uid()}`
  await link(page, "Test ID", sub, account.email)
  await expect(settingsSection(page, "Other ID").getByRole("button", { name: "Link", exact: true })).toBeVisible()
  // The same user id at another provider is someone else.
  await signOut(page)
  await continueWith(page, "Other ID", sub, account.email)
  await page.waitForURL(/\/login/)
  await expect(page.getByText(NOT_LINKED)).toBeVisible()
})

test("a provider user with someone else's email gets no access", async ({ page, uid }) => {
  const victim = await registerWithPasskey(page, uid())
  await signOut(page)
  // The attacker set the victim's address as their own email at the provider.
  await continueWith(page, "Test ID", `attacker-${uid()}`, victim.email)
  await page.waitForURL(/\/login/)
  // Same answer as for an address without an account (see "a provider never creates an account").
  expect(new URL(page.url()).searchParams.get("error")).toBe("provider_not_linked")
  await expect(page.getByText(NOT_LINKED)).toBeVisible()
  await page.goto("/settings")
  await page.waitForURL(/\/login/)
})

test("one provider account links to one SkyLearn account only", async ({ page, newDevice, uid }) => {
  const first = await registerWithPasskey(page, uid())
  const sub = `shared-${uid()}`
  await link(page, "Test ID", sub, first.email)

  const other = await newDevice()
  await registerWithPasskey(other, uid())
  await link(other, "Test ID", sub, first.email)
  await expect(other.getByText("This account at the provider is already linked to another SkyLearn account.")).toBeVisible()
  await expect(settingsSection(other, "Test ID").getByRole("button", { name: "Link", exact: true })).toBeVisible()
})
