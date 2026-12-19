import { MAIL_INSTANCES } from "./env.mjs"
import { expect, test } from "./fixtures"

// GUEST_MODE "false" (set on the instance without mail): learning needs an account. The app pages
// send guests to sign in and come back afterwards; the start page stays public without its guest links.

test.use({ baseURL: `http://localhost:${MAIL_INSTANCES.none.port}` })

test("guests are sent to sign in and see no way to learn without an account", async ({ page }) => {
  await page.goto("/topics/flags-europe")
  await expect(page).toHaveURL(/\/login\?redirect=%2Ftopics%2Fflags-europe$/)
  await expect(page.getByLabel("Email")).toBeVisible()
  await expect(page.getByTestId("login-try-guest")).toHaveCount(0)

  await page.goto("/de/dashboard")
  await expect(page).toHaveURL(/\/de\/login\?redirect=/)

  await page.goto("/")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Remember")
  await expect(page.getByTestId("landing-try-guest")).toHaveCount(0)
  await expect(page.getByText("Yes. Sign in with")).toBeAttached()
})
