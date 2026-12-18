import { expect, registerWithPasskey, test } from "./fixtures"

// The phone navigation: the topics page with its filters and the collection page with the kind
// selector, and the "Me" tab that holds what the account menu holds on wide screens.

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

test("the topics tab lists collections, filters packs and picks a kind", async ({ page }) => {
  await page.goto("/dashboard")
  await page.getByRole("navigation", { name: "Main menu" }).getByRole("link", { name: "Topics" }).click()
  await expect(page).toHaveURL(/\/topics$/)
  await expect(page.getByRole("heading", { name: "Topics", level: 1 })).toBeVisible()
  await expect(page.getByTestId("collection-tile-geography")).toBeVisible()

  // A collection filter shows a list with a row per pack.
  await page.getByTestId("topics-filter-mythology").click()
  await expect(page).toHaveURL(/filter=mythology/)
  await expect(page.locator("[data-testid^='pack-row-']").first()).toBeVisible()
  await expect(page.getByTestId("collection-tile-geography")).toHaveCount(0)

  // The search looks through every pack.
  await page.getByTestId("topics-filter-all").click()
  await page.getByTestId("topics-search").fill("flags of europe")
  await expect(page.getByTestId("pack-row-flags-europe")).toBeVisible()

  // Geography: countries first, the selector switches to flags.
  await page.getByTestId("topics-search").fill("")
  await page.getByTestId("collection-tile-geography").click()
  await expect(page).toHaveURL(/\/collections\/geography$/)
  await expect(page.getByTestId("kind-select")).toContainText("Countries")
  await expect(page.getByTestId("pack-row-countries-europe")).toContainText("0 of 46 known")
  await page.getByTestId("kind-select").click()
  await page.getByTestId("kind-flags").click()
  await expect(page).toHaveURL(/kind=flags/)
  await expect(page.getByTestId("kind-select")).toContainText("Flags")
  await page.getByTestId("pack-row-flags-europe").click()
  await expect(page).toHaveURL(/\/topics\/flags-europe/)
})

test("the me tab shows the account, theme and sign-out", async ({ page, uid }) => {
  const account = await registerWithPasskey(page, uid())
  await page.goto("/dashboard")
  await page.getByTestId("tab-me").click()
  await expect(page).toHaveURL(/\/me$/)
  await expect(page.getByText(account.username, { exact: true })).toBeVisible()

  await page.getByRole("radio", { name: "Light" }).click()
  await expect(page.locator("html")).not.toHaveClass(/dark/)
  await page.getByRole("radio", { name: "Dark" }).click()

  await page.getByRole("link", { name: "Notifications" }).click()
  await expect(page).toHaveURL(/section=notifications/)
  await page.getByRole("link", { name: "All settings" }).click()
  await expect(page).toHaveURL(/\/me$/)

  await page.getByRole("button", { name: "Sign out" }).click()
  await page.waitForURL(/\/login/)
})

test("the magnifier in the header opens the search", async ({ page }) => {
  await page.goto("/dashboard")
  await page.getByTestId("header-search").click()
  const dialog = page.getByTestId("search-dialog")
  await dialog.getByTestId("search-input").fill("planets")
  await dialog.getByRole("option").first().click()
  await expect(page).toHaveURL(/\/topics\/planets-/)
  await expect(dialog).toHaveCount(0)
})
