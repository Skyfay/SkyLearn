import { expect, finishSetup, newPassword, raiseAuthEpoch, registerWithPassword, settingsSection, signInWithPassword, signOut, test, waitForTurnstile, type Account } from "./fixtures"
import type { Page } from "@playwright/test"

async function recover(page: Page, account: Account, code: string) {
  await page.goto("/recover")
  await page.getByLabel("Email").fill(account.email)
  await page.getByLabel("Recovery code").fill(code)
  await waitForTurnstile(page)
  await page.getByRole("button", { name: "Continue" }).click()
}

test("a recovery code replaces every old way in", async ({ page, newDevice, uid }) => {
  const account = await registerWithPassword(page, uid())

  const rescuer = await newDevice()
  await recover(rescuer, account, account.recoveryCodes[0])
  await rescuer.waitForURL(/\/welcome/)
  await expect(rescuer.getByText("Secure your account")).toBeVisible()
  // The app stays closed until the recovery is finished.
  await rescuer.goto("/dashboard")
  await rescuer.waitForURL(/\/welcome/)

  // The old device is signed out and the old password no longer works, right away.
  await page.goto("/settings")
  await page.waitForURL(/\/login/)
  await signInWithPassword(page, account.email, account.password!)
  await expect(page.getByText("Email or password is wrong.")).toBeVisible()

  // A new password set during recovery only gives a restricted session until it is finished.
  const fresh = newPassword(uid())
  await rescuer.getByRole("button", { name: "Continue" }).click()
  await rescuer.getByRole("button", { name: "Set password" }).click()
  await rescuer.getByLabel("Password", { exact: true }).fill(fresh)
  await rescuer.getByLabel("Repeat password").fill(fresh)
  await rescuer.getByRole("button", { name: "Set password" }).click()
  await expect(rescuer.getByText("Password saved.")).toBeVisible()
  await signInWithPassword(page, account.email, fresh)
  await page.waitForURL(/\/welcome/)
  await expect(page.getByText("Secure your account")).toBeVisible()

  const codes = await finishSetup(rescuer)
  expect(codes).toHaveLength(10)
  expect(codes).not.toContain(account.recoveryCodes[1])

  // The used code and the old codes are gone.
  const third = await newDevice()
  await recover(third, account, account.recoveryCodes[1])
  await expect(third.getByText("Email or recovery code is wrong.")).toBeVisible()
  await signInWithPassword(third, account.email, fresh)
  await third.waitForURL(/\/dashboard/)
})

test("a wrong recovery code is refused", async ({ page, uid }) => {
  const account = await registerWithPassword(page, uid())
  await signOut(page)
  await recover(page, account, "aaaa-bbbb-cccc")
  await expect(page.getByText("Email or recovery code is wrong.")).toBeVisible()
  await recover(page, { ...account, email: `nobody-${uid()}@example.com` }, account.recoveryCodes[0])
  await expect(page.getByText("Email or recovery code is wrong.")).toBeVisible()
})

test("a session from before every sign-in method was removed stops working", async ({ page, uid }) => {
  const account = await registerWithPassword(page, uid())
  await page.goto("/settings")
  await expect(settingsSection(page, "Account")).toBeVisible()

  // As if a recovery had started while this session was being written.
  raiseAuthEpoch(account.email)
  const stale = await page.request.get("/api/auth/get-session")
  expect(stale.status()).toBe(401)
  expect((await stale.json()).code).toBe("CREDENTIALS_CHANGED")
  await page.goto("/settings")
  await page.waitForURL(/\/login/)

  // A new sign-in works again under the new epoch.
  await signInWithPassword(page, account.email, account.password!)
  await page.waitForURL(/\/dashboard/)
})
