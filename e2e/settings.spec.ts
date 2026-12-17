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
  await expect(account.getByText(name, { exact: true })).toBeVisible()
  await expect(account.getByText(/Next change possible on/)).toBeVisible()
  await expect(account.getByRole("button", { name: "Change" })).toHaveCount(0)
})

test("other devices are listed and can be signed out", async ({ page, newDevice, uid }) => {
  const account = await registerWithPassword(page, uid())
  const other = await newDevice()
  await signInWithPassword(other, account.email, account.password!)
  await other.waitForURL(/\/dashboard/)

  await page.goto("/settings?section=devices")
  const devices = settingsSection(page, "Devices")
  await expect(devices.getByRole("listitem")).toHaveCount(2)
  await devices.getByRole("button", { name: "Sign out all other devices" }).click()
  await expect(devices.getByRole("listitem")).toHaveCount(1)
  await other.goto("/settings")
  await other.waitForURL(/\/login/)
})

test("new recovery codes replace the old ones", async ({ page, api, uid }) => {
  const account = await registerWithPassword(page, uid())
  await page.goto("/settings?section=security")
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
  await page.goto("/settings?section=leave")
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
  await expect(section.getByText("status", { exact: true })).toBeVisible()
})

test("settings show one category at a time, on phones listed on the me page", async ({ page, uid }) => {
  const account = await registerWithPassword(page, uid())
  await page.goto("/settings")
  const nav = page.getByRole("navigation", { name: "Settings" })
  await expect(nav.getByRole("link", { name: "Account" })).toHaveAttribute("aria-current", "page")
  await expect(settingsSection(page, "Account").getByText(account.email)).toBeVisible()
  // Password without authenticator app: the category carries a warning dot.
  await expect(nav.getByLabel("Authenticator app off")).toBeVisible()

  await nav.getByRole("link", { name: "Sign-in & security" }).click()
  await expect(page).toHaveURL(/section=security/)
  await expect(settingsSection(page, "Passkeys")).toBeVisible()
  await expect(settingsSection(page, "Account")).toHaveCount(0)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole("link", { name: "All settings" }).click()
  await expect(page).toHaveURL(/\/me$/)
  const devices = page.getByRole("link", { name: /Devices/ })
  await expect(devices).toContainText("Devices signed in: 1")
  await expect(page.getByRole("link", { name: /Sign-in & security/ })).toContainText("Password · Authenticator off")
  await devices.click()
  await expect(settingsSection(page, "Devices").getByRole("listitem")).toHaveCount(1)
  await expect(page.getByRole("link", { name: "All settings" })).toBeVisible()
})

test("appearance switches the theme and the language", async ({ page, uid }) => {
  await registerWithPassword(page, uid())
  await page.emulateMedia({ colorScheme: "light" })
  await page.goto("/settings?section=appearance")
  const html = page.locator("html")
  await expect(html).toHaveClass(/dark/)
  const theme = page.getByRole("radiogroup", { name: "Theme" })
  await expect(theme.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true")

  await theme.getByRole("radio", { name: "System" }).click()
  await expect(html).not.toHaveClass(/dark/)
  await page.emulateMedia({ colorScheme: "dark" })
  await expect(html).toHaveClass(/dark/)
  // Kept on reload, before React starts.
  await page.emulateMedia({ colorScheme: "light" })
  await page.reload()
  await expect(html).not.toHaveClass(/dark/)
  await expect(page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true")

  await page.getByRole("radiogroup", { name: "Language" }).getByRole("radio", { name: "Deutsch" }).click()
  await expect(page.getByRole("heading", { name: "Darstellung" })).toBeVisible()
  await expect(page).toHaveURL(/\/de\/settings/)
})

test("language and theme follow the account to a new device", async ({ page, newDevice, uid }) => {
  const account = await registerWithPassword(page, uid())
  await page.goto("/settings?section=appearance")
  await page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name: "Light" }).click()
  await page.getByRole("radiogroup", { name: "Language" }).getByRole("radio", { name: "Deutsch" }).click()
  await expect(page).toHaveURL(/\/de\/settings/)

  // A new device starts in dark English until the account's choice arrives after sign-in.
  const other = await newDevice()
  await signInWithPassword(other, account.email, account.password!)
  await other.waitForURL(/\/de\/dashboard/)
  await expect(other.locator("html")).not.toHaveClass(/dark/)

  // The theme button in the top bar is stored too: the first device takes it on its next load.
  const saved = other.waitForResponse((response) => response.url().endsWith("/api/auth/account/appearance"))
  await other.getByRole("button", { name: "Hell- oder Dunkelmodus umschalten" }).click()
  await expect(other.locator("html")).toHaveClass(/dark/)
  expect((await saved).status()).toBe(200)
  await page.reload()
  await expect(page.locator("html")).toHaveClass(/dark/)
})

test("the accent colour is kept with the account and applied before React starts", async ({ page, newDevice, uid }) => {
  const account = await registerWithPassword(page, uid())
  const html = page.locator("html")
  await page.goto("/settings?section=appearance")
  await expect(html).toHaveAttribute("data-accent", "indigo")
  const accent = page.getByRole("radiogroup", { name: "Accent colour" })
  await expect(accent.getByRole("radio", { name: "Default" })).toHaveAttribute("aria-checked", "true")
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/auth/account/appearance"))
  await accent.getByRole("radio", { name: "Coral" }).click()
  await expect(html).toHaveAttribute("data-accent", "coral")
  expect((await saved).status()).toBe(200)
  await page.reload()
  await expect(html).toHaveAttribute("data-accent", "coral")

  const other = await newDevice()
  await signInWithPassword(other, account.email, account.password!)
  await other.waitForURL(/\/dashboard/)
  await expect(other.locator("html")).toHaveAttribute("data-accent", "coral")

  await accent.getByRole("radio", { name: "Indigo Default" }).click()
  await expect(html).toHaveAttribute("data-accent", "indigo")

  // An own colour: refused when it would not stand out in one theme, kept with the account otherwise.
  await page.getByTestId("accent-own").click()
  const hex = page.getByTestId("accent-own-hex")
  await hex.fill("#ffd400")
  await expect(page.getByTestId("accent-own-problem")).toContainText("Too light")
  await expect(page.getByRole("button", { name: "Use this colour" })).toBeDisabled()
  await hex.fill("#0e7490")
  await page.getByRole("button", { name: "Use this colour" }).click()
  await expect(html).toHaveAttribute("data-accent", "custom")
  await expect(accent.getByRole("radio", { name: "#0E7490" })).toHaveAttribute("aria-checked", "true")
  await page.reload()
  await expect(html).toHaveAttribute("data-accent", "custom")
  expect(await html.evaluate((el) => el.style.getPropertyValue("--accent-custom"))).toBe("#0e7490")
  await other.reload()
  await expect(other.locator("html")).toHaveAttribute("data-accent", "custom")
})
