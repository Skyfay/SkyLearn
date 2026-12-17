import { enableTotp, expect, newPassword, registerUntilMethod, registerWithPassword, signInWithPassword, signOut, test, totp } from "./fixtures"

test("a wrong password is refused", async ({ page, uid }) => {
  const account = await registerWithPassword(page, uid())
  await signOut(page)
  await signInWithPassword(page, account.email, `${account.password}x`)
  await expect(page.getByText("Email or password is wrong.")).toBeVisible()
  await signInWithPassword(page, "nobody-" + uid() + "@example.com", account.password!)
  await expect(page.getByText("Email or password is wrong.")).toBeVisible()
})

test("a password from a data breach is refused", async ({ page, uid }) => {
  const id = uid()
  await registerUntilMethod(page, `breach-${id}@example.com`, `breach_${id}`)
  await page.getByRole("button", { name: "Set password" }).click()
  await page.getByLabel("Password", { exact: true }).fill("passwordpassword")
  await page.getByLabel("Repeat password").fill("passwordpassword")
  await page.getByRole("button", { name: "Set password" }).click()
  await expect(page.getByText("This password appears in known data breaches.", { exact: false })).toBeVisible()
})

test("authenticator app: code, backup code, trusted device, forgotten after a password change", async ({ page, uid }) => {
  const account = await registerWithPassword(page, uid())
  const { secret, backupCodes } = await enableTotp(page, account.password!)
  expect(backupCodes.length).toBeGreaterThan(0)

  // Password alone is not enough; a wrong code is refused, the right one signs in.
  await signOut(page)
  await signInWithPassword(page, account.email, account.password!)
  await expect(page.getByText("Two-step sign-in")).toBeVisible()
  await page.getByLabel("6-digit code").fill(totp(secret) === "000000" ? "111111" : "000000")
  await page.getByRole("button", { name: "Verify" }).click()
  await expect(page.getByText("The code is wrong.")).toBeVisible()
  await page.getByLabel("6-digit code").fill(totp(secret))
  await page.getByRole("button", { name: "Verify" }).click()
  await page.waitForURL(/\/dashboard/)

  // A backup code works once.
  await signOut(page)
  await signInWithPassword(page, account.email, account.password!)
  await page.getByRole("button", { name: "Use a backup code" }).click()
  await page.getByLabel("Backup code").fill(backupCodes[0])
  await page.getByText("Trust this device for 30 days").click()
  await page.getByRole("button", { name: "Verify" }).click()
  await page.waitForURL(/\/dashboard/)

  // The trusted device skips the second step.
  await signOut(page)
  await signInWithPassword(page, account.email, account.password!)
  await page.waitForURL(/\/dashboard/)

  // After a password change the device asks again.
  const changed = newPassword(uid())
  await page.goto("/settings?section=security")
  await page.getByRole("button", { name: "Change password" }).click()
  await page.getByLabel("Current password").fill(account.password!)
  await page.getByLabel("New password").fill(changed)
  await page.getByLabel("Repeat password").fill(changed)
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Password changed. Your other devices were signed out.")).toBeVisible()
  await signOut(page)
  await signInWithPassword(page, account.email, changed)
  await expect(page.getByText("Two-step sign-in")).toBeVisible()
})

test("a password change signs out the other devices", async ({ page, newDevice, uid }) => {
  const account = await registerWithPassword(page, uid())
  const other = await newDevice()
  await signInWithPassword(other, account.email, account.password!)
  await other.waitForURL(/\/dashboard/)

  const changed = newPassword(uid())
  await page.goto("/settings?section=security")
  await page.getByRole("button", { name: "Change password" }).click()
  await page.getByLabel("Current password").fill(account.password!)
  await page.getByLabel("New password").fill(changed)
  await page.getByLabel("Repeat password").fill(changed)
  await page.getByRole("button", { name: "Save" }).click()
  await expect(page.getByText("Password changed.", { exact: false })).toBeVisible()

  await other.goto("/settings")
  await other.waitForURL(/\/login/)
  await signInWithPassword(other, account.email, account.password!)
  await expect(other.getByText("Email or password is wrong.")).toBeVisible()
})

test("turning off the authenticator app", async ({ page, uid }) => {
  const account = await registerWithPassword(page, uid())
  await enableTotp(page, account.password!)
  await page.getByRole("button", { name: "Close" }).click()
  await page.getByRole("button", { name: "Turn off" }).click()
  await page.getByRole("dialog").getByLabel("Password").fill(account.password!)
  await page.getByRole("dialog").getByRole("button", { name: "Continue" }).click()
  await expect(page.getByRole("button", { name: "Set up" })).toBeVisible()
  await signOut(page)
  await signInWithPassword(page, account.email, account.password!)
  await page.waitForURL(/\/dashboard/)
})
