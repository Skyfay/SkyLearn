import type { Page } from "@playwright/test"
import { enableTotp, expect, registerWithPasskey, registerWithPassword, settingsSection, signInWithPassword, signOut, test } from "./fixtures"

test("the last passkey cannot be removed, a second one can", async ({ page, authenticator, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/settings?section=security")
  const passkeys = settingsSection(page, "Passkeys")
  await passkeys.getByRole("button", { name: "Remove" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click()
  await expect(page.getByText("Add another way to sign in first.")).toBeVisible()

  // A second passkey lives on another authenticator (one authenticator holds one per account).
  const { authenticatorId: second } = await authenticator.cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "usb", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  })
  await passkeys.getByRole("button", { name: "Add passkey" }).click()
  await passkeys.getByLabel("What should this passkey be called?").fill("Security key")
  await passkeys.getByRole("button", { name: "Continue" }).click()
  await expect(passkeys.getByRole("button", { name: "Remove" })).toHaveCount(2)
  await expect(passkeys.getByText("Security key", { exact: true })).toBeVisible()
  const onSecond = await authenticator.cdp.send("WebAuthn.getCredentials", { authenticatorId: second })
  expect(onSecond.credentials).toHaveLength(1)
  await passkeys.getByRole("button", { name: "Remove" }).first().click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click()
  await expect(passkeys.getByRole("button", { name: "Remove" })).toHaveCount(1)
})

test("a passkey replaces the password after a warning", async ({ page, newDevice, uid }) => {
  const account = await registerWithPassword(page, uid())
  await enableTotp(page, account.password!)
  const other = await newDevice()
  await signInWithPassword(other, account.email, account.password!)
  await expect(other.getByText("Two-step sign-in")).toBeVisible()

  await page.goto("/settings?section=security")
  await addPasskey(page)
  const warning = page.getByRole("alertdialog")
  await expect(warning.getByText("Replace your password with a passkey?")).toBeVisible()
  // Cancelling keeps everything as it was.
  await warning.getByRole("button", { name: "Cancel" }).click()
  await expect(settingsSection(page, "Password")).toBeVisible()

  // The name form stays open after cancelling the warning.
  await settingsSection(page, "Passkeys").getByRole("button", { name: "Continue" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Replace password" }).click()
  await expect(settingsSection(page, "Password")).toHaveCount(0, { timeout: 15_000 })
  await expect(settingsSection(page, "Authenticator app")).toHaveCount(0)

  await signOut(page)
  await signInWithPassword(page, account.email, account.password!)
  await expect(page.getByText("Email or password is wrong.")).toBeVisible()
  await page.getByRole("button", { name: "Sign in with a passkey" }).click()
  await page.waitForURL(/\/dashboard/)
})

test("a passkey gets a name from the device and can be renamed", async ({ page, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/settings?section=security")
  const passkeys = settingsSection(page, "Passkeys")
  // Setup names the first passkey after the device (the "Desktop Chrome" profile reports Windows).
  await expect(passkeys.getByText("Windows PC · Chrome", { exact: true })).toBeVisible()

  await passkeys.getByRole("button", { name: "Rename" }).click()
  const field = passkeys.getByLabel("Name of the passkey")
  await expect(field).toHaveValue("Windows PC · Chrome")
  // Cancelling keeps the old name.
  await field.fill("Something else")
  await passkeys.getByRole("button", { name: "Cancel" }).click()
  await expect(passkeys.getByText("Windows PC · Chrome", { exact: true })).toBeVisible()

  await passkeys.getByRole("button", { name: "Rename" }).click()
  await passkeys.getByLabel("Name of the passkey").fill("Work laptop")
  await passkeys.getByRole("button", { name: "Save" }).click()
  await expect(passkeys.getByText("Work laptop", { exact: true })).toBeVisible()
  await page.reload()
  await expect(settingsSection(page, "Passkeys").getByText("Work laptop", { exact: true })).toBeVisible()

  // Adding another one suggests a name first.
  await settingsSection(page, "Passkeys").getByRole("button", { name: "Add passkey" }).click()
  await expect(page.getByLabel("What should this passkey be called?")).toHaveValue("Windows PC · Chrome")
})

/** Starts adding a passkey and keeps the suggested name. */
async function addPasskey(page: Page): Promise<void> {
  const passkeys = settingsSection(page, "Passkeys")
  await passkeys.getByRole("button", { name: "Add passkey" }).click()
  await passkeys.getByRole("button", { name: "Continue" }).click()
}
