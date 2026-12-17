import type { Page } from "@playwright/test"
import { ageSessions, enableTotp, expect, makeAdmin, registerWithPasskey, registerWithPassword, signInWithPasskey, test } from "./fixtures"

// The admin area: who may open it, the user list, and the actions on one account (end sessions,
// ban, unban, role, delete), each written to the admin log.

test.use({ viewport: { width: 1440, height: 900 } })

async function openUser(page: Page, username: string) {
  await page.goto("/admin")
  await page.getByLabel("Search name or email").fill(username)
  await expect(page.getByTestId("admin-users").locator("tbody tr")).toHaveCount(1)
  await page.getByTestId(`admin-user-${username}`).getByRole("link").click()
  await expect(page.getByRole("heading", { name: `@${username}` })).toBeVisible()
}

test("users without the admin role get no admin area", async ({ page, uid, ip }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/settings")
  await page.getByRole("button", { name: "Account menu" }).click()
  await expect(page.getByRole("dialog").getByRole("link", { name: "Profile" })).toBeVisible()
  await expect(page.getByRole("link", { name: "Admin dashboard" })).toHaveCount(0)
  await page.keyboard.press("Escape")
  await page.goto("/admin")
  await page.waitForURL(/\/dashboard/)
  for (const path of ["/api/admin/overview", "/api/admin/users"]) {
    expect((await page.request.get(path, { headers: { "cf-connecting-ip": ip } })).status()).toBe(403)
  }
  const anonymous = await page.context().browser()!.newContext()
  expect((await anonymous.request.get(`${new URL(page.url()).origin}/api/admin/overview`)).status()).toBe(401)
  await anonymous.close()
})

test("an admin who signs in with a password needs the authenticator app", async ({ page, uid, ip }) => {
  const account = await registerWithPassword(page, uid())
  makeAdmin(account.email)
  await page.goto("/admin")
  await expect(page.getByTestId("admin-2fa-required")).toBeVisible()
  const refused = await page.request.get("/api/admin/overview", { headers: { "cf-connecting-ip": ip } })
  expect(await refused.json()).toEqual({ code: "ADMIN_2FA_REQUIRED" })
  await enableTotp(page, account.password!)
  await page.goto("/admin")
  await expect(page.getByRole("heading", { name: "Instance overview" })).toBeVisible()
})

test("an admin ends sessions, bans, unbans, sets the role and deletes an account", async ({ page, uid, newDevice }) => {
  const device = await newDevice()
  const target = await registerWithPasskey(device, uid())
  const admin = await registerWithPasskey(page, uid())
  makeAdmin(admin.email)

  // The account menu leads admins to the admin area.
  await page.goto("/dashboard")
  await page.getByRole("button", { name: "Account menu" }).click()
  await page.getByRole("dialog").getByRole("link", { name: "Admin dashboard" }).click()
  await page.waitForURL(/\/admin$/)
  await expect(page.getByRole("heading", { name: "Instance overview" })).toBeVisible()
  await expect(page.getByTestId("admin-kpi-users")).not.toHaveText("–")

  // Own account: shown, but no actions.
  await openUser(page, admin.username)
  await expect(page.getByText("This is your own account.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Ban" })).toHaveCount(0)

  // End the target's session: the device is signed out.
  await openUser(page, target.username)
  await expect(page.getByTestId("admin-user-status")).toHaveAttribute("data-status", "active")
  await expect(page.getByTestId("admin-session")).toHaveCount(1)
  await page.getByTestId("admin-session").getByRole("button", { name: "End" }).click()
  await expect(page.getByTestId("admin-session")).toHaveCount(0)
  await expect(page.getByTestId("admin-log")).toContainText("Session ended")
  await device.goto("/settings")
  await device.waitForURL(/\/login/)

  // Ban for 7 days: sessions end and signing in is refused.
  await signInWithPasskey(device)
  await page.reload()
  await expect(page.getByTestId("admin-session")).toHaveCount(1)
  await page.getByRole("button", { name: "Ban" }).click()
  await page.getByRole("alertdialog").getByLabel("Reason (optional)").fill("Spam")
  await page.getByRole("alertdialog").getByRole("button", { name: "7 days" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Ban" }).click()
  await expect(page.getByTestId("admin-user-status")).toHaveAttribute("data-status", "banned")
  await expect(page.getByText("Reason: Spam")).toBeVisible()
  await expect(page.getByTestId("admin-session")).toHaveCount(0)
  await device.goto("/settings")
  await device.waitForURL(/\/login/)
  await device.getByRole("button", { name: "Sign in with a passkey" }).click()
  await expect(device.getByText("This account is blocked.")).toBeVisible()

  // Unban: signing in works again.
  await page.getByRole("button", { name: "Unban" }).click()
  await expect(page.getByTestId("admin-user-status")).not.toHaveAttribute("data-status", "banned")
  await signInWithPasskey(device)

  // Role: an admin cannot be banned or deleted until the role is gone again.
  await page.getByTestId("admin-role").getByRole("radio", { name: "Admin" }).click()
  await expect(page.getByTestId("admin-log")).toContainText("Role set to Admin")
  await expect(page.getByRole("button", { name: "Ban" })).toBeDisabled()
  await page.getByTestId("admin-role").getByRole("radio", { name: "User" }).click()
  await expect(page.getByTestId("admin-log")).toContainText("Role set to User")
  await expect(page.getByRole("button", { name: "Ban" })).toBeEnabled()

  // Delete: only with the account's email typed in.
  await page.getByRole("button", { name: "Delete account" }).click()
  const confirm = page.getByRole("alertdialog").getByRole("button", { name: "Delete for good" })
  await page.getByRole("alertdialog").getByRole("textbox").fill("someone@example.com")
  await expect(confirm).toBeDisabled()
  await page.getByRole("alertdialog").getByRole("textbox").fill(target.email)
  await confirm.click()
  await page.waitForURL(/\/admin$/)
  await page.getByLabel("Search name or email").fill(target.username)
  await expect(page.getByText("No users match.")).toBeVisible()
  await device.goto("/settings")
  await device.waitForURL(/\/login/)
})

test("changing a role needs a recent sign-in", async ({ page, uid, newDevice, ip }) => {
  const device = await newDevice()
  const target = await registerWithPasskey(device, uid())
  const admin = await registerWithPasskey(page, uid())
  makeAdmin(admin.email)
  ageSessions(admin.email)
  await openUser(page, target.username)
  await page.getByTestId("admin-role").getByRole("radio", { name: "Admin" }).click()
  await expect(page.getByRole("alertdialog")).toContainText("Please sign in again")

  // The API refuses it, and other actions still work without a fresh sign-in.
  const id = new URL(page.url()).pathname.split("/").at(-1)!
  const headers = { "cf-connecting-ip": ip, "content-type": "application/json" }
  const role = await page.request.post(`/api/admin/users/${id}/role`, { headers, data: { role: "admin" } })
  expect(await role.json()).toEqual({ code: "SESSION_NOT_FRESH" })
  expect((await page.request.post(`/api/admin/users/${id}/revoke-sessions`, { headers, data: {} })).status()).toBe(200)
  // Forms and unknown body fields are refused.
  expect((await page.request.post(`/api/admin/users/${id}/ban`, { headers: { "cf-connecting-ip": ip }, form: { reason: "x" } })).status()).toBe(415)
  expect((await page.request.post(`/api/admin/users/${id}/ban`, { headers, data: { reason: "x", role: "admin" } })).status()).toBe(400)
  // Also actions without a body: a form must not lift a ban.
  expect((await page.request.post(`/api/admin/users/${id}/unban`, { headers: { "cf-connecting-ip": ip }, form: {} })).status()).toBe(415)
  expect((await page.request.post(`/api/admin/users/${id}/unban`, { headers: { "cf-connecting-ip": ip }, multipart: {} })).status()).toBe(415)
})
