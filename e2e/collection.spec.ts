import { expect, registerWithPasskey, test } from "./fixtures"

// The geography overview: a card per region with a row per pack, the game mode switch and the
// sidebar entries per kind of pack, which fold away.

test("the geography overview lists every region and follows the game mode", async ({ page }) => {
  await page.goto("/dashboard")
  await page.getByRole("link", { name: "Geography" }).first().click()
  await expect(page).toHaveURL(/\/collections\/geography$/)

  for (const region of ["europe", "north-america", "south-america", "africa", "asia", "oceania", "world"]) {
    await expect(page.getByTestId(`group-${region}`)).toBeVisible()
  }
  const europe = page.getByTestId("group-europe")
  await expect(europe.locator("[data-testid^='row-']")).toHaveText([/Countries/, /Flags/, /Capitals/])
  // The header counts the known items instead of drawing a dot per item.
  await expect(europe.getByTestId("group-bar")).toContainText("0 of 46 known")

  // Pin: every pack has a map exercise.
  await expect(europe.locator("[data-available='false']")).toHaveCount(0)

  // Type: the map packs cannot be typed.
  await page.getByTestId("mode-type-in").click()
  await expect(page).toHaveURL(/mode=type-in/)
  await expect(page.getByTestId("row-countries-europe")).toHaveAttribute("data-available", "false")
  // A row opens the pack with the mode already chosen, to start from there.
  await page.getByTestId("row-capitals-europe").click()
  await expect(page).toHaveURL(/\/topics\/capitals-europe\?.*answer=type-in/)
  await page.getByTestId("pack-start").click()
  await expect(page.getByRole("button", { name: "Options" })).toContainText("Type")
  await page.getByRole("button", { name: "Options" }).click()
  await expect(page.getByRole("radiogroup", { name: "Answer" }).getByRole("radio", { name: "Type" })).toHaveAttribute("aria-checked", "true")

  // The region's name opens its countries, with the difficulty to pick.
  await page.goto("/collections/geography")
  await page.getByTestId("group-link-europe").click()
  await expect(page).toHaveURL(/\/topics\/countries-europe$/)
  await page.getByTestId("pack-start").click()
  await page.getByRole("button", { name: "Options" }).click()
  await expect(page.getByRole("radiogroup", { name: "Difficulty" }).getByRole("radio", { name: "Hard" })).toHaveCount(1)

  // ?kind=flags: only the flags, a card per region whose title opens the pack.
  await page.goto("/collections/geography?kind=flags")
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Flags")
  await expect(page.getByTestId("group-world").locator("[data-testid^='row-']")).toHaveCount(1)
  await page.getByTestId("group-oceania").getByRole("link", { name: "Oceania", exact: true }).click()
  await expect(page).toHaveURL(/\/topics\/flags-oceania$/)
})

test("space opens in a mode every pack has and keeps the others reachable", async ({ page }) => {
  // Only the planets and moons can be put in order, so the default is the first mode all six packs share.
  await page.goto("/collections/space")
  await expect(page.locator("nav[aria-label='Game mode'] a").first()).toHaveAttribute("data-testid", "mode-type-in")
  await expect(page.locator("[data-available='false']")).toHaveCount(0)

  // In Order the constellations are not playable, but their row still opens the pack.
  await page.getByTestId("mode-order").click()
  const zodiac = page.getByTestId("row-constellations-zodiac")
  await expect(zodiac).toHaveAttribute("data-available", "false")
  await expect(zodiac).toContainText("other modes")
  await zodiac.click()
  await expect(page).toHaveURL(/\/topics\/constellations-zodiac$/)
})

test("a flag is found on the map", async ({ page }) => {
  await page.goto("/learn/flags-south-america?exercise=flag-on-map&mode=practice")
  await expect(page.getByText("Whose flag is this?")).toBeVisible()
  // The flag is the prompt; the country's name is not shown.
  const key = await page.getByTestId("map-target").getAttribute("data-key")
  await expect(page.locator(`section img[src*="/flags/${key}."]`)).toBeVisible()
  await expect(page.locator("h1")).toHaveCount(0)
})

test("the account menu holds the settings, theme and language", async ({ page, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/dashboard")
  // Settings are no sidebar entry any more.
  await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveCount(0)
  await page.getByRole("button", { name: "Account menu" }).click()
  const menu = page.getByRole("dialog")
  await expect(menu.getByRole("button", { name: "Sign out" })).toBeVisible()

  // The theme switch works in place and keeps the menu open.
  await menu.getByRole("radio", { name: "Light" }).click()
  await expect(page.locator("html")).not.toHaveClass(/dark/)
  await menu.getByRole("radio", { name: "Dark" }).click()
  await expect(page.locator("html")).toHaveClass(/dark/)

  // A settings entry opens its category and closes the menu.
  await menu.getByRole("link", { name: "Sign-in & security" }).click()
  await expect(page).toHaveURL(/\/settings\?section=security/)
  await expect(page.getByRole("dialog")).toHaveCount(0)
})
