import { expect, test } from "./fixtures"

// The geography overview: a card per region with a row per pack, the game mode switch and the
// "by exercise" view, reached from the sidebar.

test("the geography overview lists every region and follows the game mode", async ({ page }) => {
  await page.goto("/dashboard")
  await page.getByRole("link", { name: "Geography" }).first().click()
  await expect(page).toHaveURL(/\/collections\/geography$/)

  for (const region of ["europe", "north-america", "south-america", "africa", "asia", "oceania", "world"]) {
    await expect(page.getByTestId(`group-${region}`)).toBeVisible()
  }
  const europe = page.getByTestId("group-europe")
  await expect(europe.locator("[data-testid^='row-']")).toHaveText([/Countries/, /Flags/, /Capitals/])

  // Pin: every pack has a map exercise.
  await expect(europe.locator("[data-available='false']")).toHaveCount(0)

  // Type: the map packs cannot be typed.
  await page.getByTestId("mode-type-in").click()
  await expect(page).toHaveURL(/mode=type-in/)
  await expect(page.getByTestId("row-countries-europe")).toHaveAttribute("data-available", "false")
  await page.getByTestId("row-capitals-europe").click()
  await expect(page).toHaveURL(/\/learn\/capitals-europe\?.*answer=type-in/)
  await expect(page.getByText("What is the capital?")).toBeVisible()

  // By exercise: a section per kind, a card per region that opens the pack.
  await page.goto("/collections/geography?view=kind")
  await expect(page.getByTestId("card-flags-world")).toBeVisible()
  await page.getByTestId("card-flags-oceania").click()
  await expect(page).toHaveURL(/\/topics\/flags-oceania$/)
})

test("a flag is found on the map", async ({ page }) => {
  await page.goto("/learn/flags-south-america?exercise=flag-on-map&mode=practice")
  await expect(page.getByText("Whose flag is this?")).toBeVisible()
  // The flag is the prompt; the country's name is not shown.
  const key = await page.getByTestId("map-target").getAttribute("data-key")
  await expect(page.locator(`section img[src*="/flags/${key}."]`)).toBeVisible()
  await expect(page.locator("h1")).toHaveCount(0)
})
