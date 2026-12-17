import type { Page } from "@playwright/test"
import { expect, test } from "./fixtures"

// The regions collection: cantons and states on their own maps (with the data's credit line),
// coats of arms as pictures, and German cities as dots.

test.use({ viewport: { width: 1440, height: 900 } })

const target = (page: Page) => page.getByTestId("map-target")
const shape = (page: Page, key: string) => page.locator(`[data-testid="map"] path[data-key="${key}"]`)

/** Clicks the label point of a shape, or the dot of a place. */
async function clickShape(page: Page, key: string) {
  const [x, y] = await shape(page, key).evaluate((el) => {
    const path = el as SVGPathElement
    const m = path.getScreenCTM()!
    const x = Number(path.dataset.x)
    const y = Number(path.dataset.y)
    return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f] as [number, number]
  })
  await page.mouse.click(x, y)
}

test("cantons are found on the map of Switzerland", async ({ page }) => {
  await page.goto("/learn/cantons-switzerland?exercise=locate-region&mode=practice&difficulty=easy")
  await expect(page.getByTestId("map-attribution")).toHaveText("© swisstopo")
  // Asked by name, shown with the canton's coat of arms.
  await expect(page.getByTestId("map-target").locator("xpath=../..").locator('img[src*="/images/swiss-cantons/"]')).toBeVisible()
  for (let i = 0; i < 3; i++) {
    const key = (await target(page).getAttribute("data-key"))!
    await clickShape(page, key)
    await expect(shape(page, key)).toHaveAttribute("data-state", "found")
  }
})

test("a coat of arms is named, and a wrong pick names the arms that were picked", async ({ page }) => {
  await page.goto("/learn/arms-germany?exercise=arms-to-name&mode=practice&answer=multiple-choice")
  await expect(page.getByText("Whose coat of arms is this?")).toBeVisible()
  await expect(page.locator('section img[src*="/images/german-states/"]')).toBeVisible()

  await page.goto("/learn/arms-germany?exercise=name-to-arms&mode=practice&answer=multiple-choice")
  await expect(page.getByText("Which coat of arms is it?")).toBeVisible()
  await expect(page.locator('section button[data-key] img[src*="/images/german-states/"]')).toHaveCount(4)
  await page.locator("section button[data-key]").first().click()
  await expect(page.getByTestId("feedback")).toContainText("coat of arms of")
  await expect(page.getByTestId("feedback-aspect")).toHaveCount(0)
})

test("German cities are dots on the map of Germany", async ({ page }) => {
  await page.goto("/learn/cities-germany-top-20?exercise=locate-city&mode=practice&difficulty=easy")
  await expect(page.getByTestId("map-attribution")).toContainText("BKG")
  // The 20 cities of the pack are dots; the other big cities are not on this map.
  await expect(page.locator('[data-testid="map"] circle[data-marker]')).toHaveCount(20)
  await expect(page.locator('[data-testid="map"] circle[data-marker="muenchen"]')).toHaveCount(1)
  await expect(page.locator('[data-testid="map"] circle[data-marker="jena"]')).toHaveCount(0)
  for (let i = 0; i < 3; i++) {
    const key = (await target(page).getAttribute("data-key"))!
    await clickShape(page, key)
    await expect(page.locator(`[data-testid="map"] circle[data-marker="${key}"]`)).toHaveAttribute("data-state", "found")
  }
})
