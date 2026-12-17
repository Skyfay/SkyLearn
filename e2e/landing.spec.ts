import { expect, test } from "./fixtures"

// The public landing page: the hero quiz plays through without an account, the topic tabs
// switch, and the calls to action lead to the registration.

test("the hero quiz plays three questions and offers an account", async ({ page }) => {
  await page.goto("/")
  const quiz = page.getByRole("region", { name: "Try it" })
  await quiz.getByRole("button", { name: /Finland/ }).click()
  await expect(quiz.getByText("Right!")).toBeVisible()
  await quiz.getByRole("button", { name: "Next" }).click()
  await quiz.getByRole("button", { name: /Hera/ }).click()
  await expect(quiz.getByText("Not quite. It is Athena.")).toBeVisible()
  await quiz.getByRole("button", { name: "Next" }).click()
  await quiz.getByRole("button", { name: /Gold/ }).click()
  await quiz.getByRole("button", { name: "Next" }).click()
  await expect(quiz.getByText("2 of 3 right")).toBeVisible()
  await quiz.getByRole("button", { name: "Create account" }).click()
  await expect(page).toHaveURL(/\/login\?tab=register/)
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
