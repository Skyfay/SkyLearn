import { expect, makeAdmin, registerWithPassword, settingsSection, signInWithPassword, test } from "./fixtures"

test("the username can be changed once in 30 days", async ({ page, uid }) => {
  await registerWithPassword(page, uid())
  await page.goto("/settings")
  const account = settingsSection(page, "Account")
  const name = `new_${uid()}`
  await account.getByRole("button", { name: "Change" }).click()
  await account.getByLabel("Username").fill(name)
  await expect(account.getByText("Available")).toBeVisible()
  await account.getByRole("button", { name: "Save" }).click()
  await expect(account.getByText(`@${name}`)).toBeVisible()
  await expect(account.getByText(/Next change possible on/)).toBeVisible()
  await expect(account.getByRole("button", { name: "Change" })).toHaveCount(0)
})

test("other devices are listed and can be signed out", async ({ page, newDevice, uid }) => {
  const account = await registerWithPassword(page, uid())
  const other = await newDevice()
  await signInWithPassword(other, account.email, account.password!)
  await other.waitForURL(/\/dashboard/)

  await page.goto("/settings")
  const devices = settingsSection(page, "Devices")
  await expect(devices.getByRole("listitem")).toHaveCount(2)
  await devices.getByRole("button", { name: "Sign out all other devices" }).click()
  await expect(devices.getByRole("listitem")).toHaveCount(1)
  await other.goto("/settings")
  await other.waitForURL(/\/login/)
})

test("new recovery codes replace the old ones", async ({ page, api, uid }) => {
  const account = await registerWithPassword(page, uid())
  await page.goto("/settings")
  const recovery = settingsSection(page, "Recovery codes")
  await recovery.getByRole("button", { name: "Create new codes" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Continue" }).click()
  await expect(recovery.getByRole("list", { name: "Recovery codes" }).locator("li")).toHaveCount(10)
  const codes = (await recovery.getByRole("list", { name: "Recovery codes" }).locator("li").allTextContents()).map((c) => c.trim())
  expect(codes).toHaveLength(10)
  const old = await api("POST", "/account/recover", { email: account.email, code: account.recoveryCodes[0] })
  expect(old.status).toBe(400)
  expect(old.body.code).toBe("INVALID_RECOVERY_CODE")
})

test("a deleted account cannot sign in", async ({ page, uid }) => {
  const account = await registerWithPassword(page, uid())
  await page.goto("/settings")
  await settingsSection(page, "Delete account").getByRole("button", { name: "Delete account" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete for good" }).click()
  await page.waitForURL((url) => !url.pathname.startsWith("/settings"))
  await signInWithPassword(page, account.email, account.password!)
  await expect(page.getByText("Email or password is wrong.")).toBeVisible()
})

test("reserved names are refused, except for admins", async ({ page, uid }) => {
  const account = await registerWithPassword(page, uid())
  await page.goto("/settings")
  const section = settingsSection(page, "Account")
  await section.getByRole("button", { name: "Change" }).click()
  // Upper case is turned into lower case while typing.
  await section.getByLabel("Username").fill("Status")
  await expect(section.getByLabel("Username")).toHaveValue("status")
  await expect(section.getByText("This name is reserved for SkyLearn itself.", { exact: false })).toBeVisible()
  await expect(section.getByRole("button", { name: "Save" })).toBeDisabled()

  makeAdmin(account.email)
  await page.reload()
  await section.getByRole("button", { name: "Change" }).click()
  await section.getByLabel("Username").fill("status")
  await expect(section.getByText("Available")).toBeVisible()
  await section.getByRole("button", { name: "Save" }).click()
  await expect(section.getByText("@status")).toBeVisible()
})
