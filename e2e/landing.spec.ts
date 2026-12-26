import { expect, registerWithPassword, test } from "./fixtures"

// The public landing page: the hero quiz plays through without an account, the topic tabs
// switch, and the calls to action lead to the registration.

test("the hero quiz plays three questions and offers an account", async ({ page }) => {
  await page.goto("/")
  const quiz = page.getByRole("region", { name: "Try it" })
  await quiz.getByRole("button", { name: /Finland/ }).click()
  await expect(quiz.getByText("Right!")).toBeVisible()
  await expect(quiz.getByRole("button", { name: /Finland/ }).locator('[data-mark="right"]')).toBeVisible()
  await expect(quiz.locator("[data-mark]")).toHaveCount(2)
  await quiz.getByRole("button", { name: "Next" }).click()
  await quiz.getByRole("button", { name: /Hera/ }).click()
  await expect(quiz.getByText("Not quite. It is Athena.")).toBeVisible()
  await expect(quiz.getByRole("button", { name: /Hera/ }).locator('[data-mark="wrong"]')).toBeVisible()
  await expect(quiz.getByRole("button", { name: /Athena/ }).locator('[data-mark="right"]')).toBeVisible()
  await quiz.getByRole("button", { name: "Next" }).click()
  await quiz.getByRole("button", { name: /Gold/ }).click()
  await quiz.getByRole("button", { name: "Next" }).click()
  await expect(quiz.getByText("2 of 3 right")).toBeVisible()
  await quiz.getByRole("button", { name: "Create account" }).click()
  await expect(page).toHaveURL(/\/login\?tab=register/)
})

test("guests can try the app from the start page and from the sign-in page", async ({ page }) => {
  await page.goto("/")
  await page.getByTestId("landing-try-guest").click()
  await expect(page).toHaveURL(/\/dashboard$/)
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome to")
  await page.goto("/login")
  await page.getByTestId("login-try-guest").click()
  await expect(page).toHaveURL(/\/dashboard$/)
})

test("signed-in users skip the start page, in the language of the address", async ({ page, uid }) => {
  await registerWithPassword(page, uid())
  await page.goto("/")
  await expect(page).toHaveURL(/\/dashboard$/)
  await page.goto("/de")
  await expect(page).toHaveURL(/\/de\/dashboard$/)
})

test("the topic tabs switch and the page is translated", async ({ page }) => {
  await page.goto("/de")
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Merk dir")
  await page.getByRole("tab", { name: "Chemie" }).click()
  await expect(page.getByRole("tabpanel")).toContainText("Das Periodensystem")
  await page.getByRole("button", { name: "Wo liegen meine Daten?" }).click()
  await expect(page.getByText("In einer Datenbank in der EU.")).toBeVisible()
  await page.getByRole("navigation", { name: "Hauptnavigation" }).getByRole("link", { name: "Open Source" }).click()
  await expect(page.getByRole("heading", { name: "Selbst hosten" })).toBeInViewport()
})

test("a chosen language sticks to the device, auto follows the browser", async ({ page }) => {
  await page.goto("/")
  const menu = page.getByRole("button", { name: /^Language/ })
  await menu.click()
  await page.getByRole("menuitemradio", { name: "Deutsch" }).click()
  await expect(page).toHaveURL(/\/de\/?$/)
  // An address without the language goes to the chosen one.
  await page.goto("/")
  await expect(page).toHaveURL(/\/de\/?$/)
  await page.getByRole("button", { name: /^Sprache/ }).click()
  await page.getByRole("menuitemradio", { name: "Auto" }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Remember")
})

test.describe("in a German browser", () => {
  test.use({ locale: "de-CH" })

  test("auto opens the German page, an English choice stays English", async ({ page }) => {
    await page.goto("/")
    await expect(page).toHaveURL(/\/de\/?$/)
    await page.getByRole("button", { name: /^Sprache/ }).click()
    await page.getByRole("menuitemradio", { name: "English" }).click()
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Remember")
    await page.goto("/")
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Remember")
    await expect(page).not.toHaveURL(/\/de/)
  })
})
