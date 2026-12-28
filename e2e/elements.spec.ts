import type { Page } from "@playwright/test"
import { expect, registerWithPasskey, test } from "./fixtures"

// The periodic table (table-tap): three tries per element like the map, and answers the server
// accepts and shows on the statistics page.

const cell = (page: Page, key: string) => page.getByTestId("periodic-table").locator(`button[data-key="${key}"]`)
const target = (page: Page) => page.getByTestId("map-target").getAttribute("data-key") as Promise<string>

test("a found element is named, three misses show the right cell", async ({ page }) => {
  await page.goto("/learn/elements-first-20?exercise=locate-in-table&mode=practice")
  await expect(page.getByText("Find in the periodic table")).toBeVisible()
  // Elements outside the pack cannot be tapped.
  await expect(cell(page, "iron")).toHaveCount(0)

  // A miss flashes red; the right pick right after it ends the flash.
  const first = await target(page)
  const missed = first === "hydrogen" ? "helium" : "hydrogen"
  await cell(page, missed).click()
  await expect(cell(page, missed)).toHaveAttribute("data-state", "wrong")
  await cell(page, first).click()
  await expect(cell(page, first)).toHaveAttribute("data-state", "late")
  await expect(cell(page, missed)).toHaveAttribute("data-state", "open")

  const second = await target(page)
  expect(second).not.toBe(first)
  const wrong = second === "hydrogen" ? "helium" : "hydrogen"
  for (let i = 0; i < 3; i++) await cell(page, wrong).click()
  await expect(cell(page, second)).toHaveAttribute("data-state", "revealed")
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "0")
  // Only the marked cell can be picked now, and picking it moves on.
  await expect(cell(page, wrong)).toBeDisabled()
  await cell(page, second).click()
  await expect.poll(() => target(page)).not.toBe(second)
  await expect(cell(page, second)).toHaveAttribute("data-state", "failed")
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "3")
})

test("a missed element comes back while learning without a mark, also on easy", async ({ page }) => {
  await page.goto("/learn/elements-first-20?exercise=locate-in-table&difficulty=easy")
  const missed = await target(page)
  const wrong = missed === "hydrogen" ? "helium" : "hydrogen"
  for (let i = 0; i < 3; i++) await cell(page, wrong).click()
  await cell(page, missed).click()
  for (let i = 0; i < 3; i++) {
    const key = await target(page)
    expect(key).not.toBe(missed)
    await cell(page, key).click()
    await expect.poll(() => target(page)).not.toBe(key)
  }
  expect(await target(page)).toBe(missed)
  await expect(page.getByTestId("periodic-table").locator('button:not([data-state="open"])')).toHaveCount(0)
  await cell(page, missed).click()
  await expect.poll(() => target(page)).not.toBe(missed)
})

test("table answers are stored and show up in the statistics", async ({ page, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/learn/elements-first-20?exercise=locate-in-table")
  for (let i = 0; i < 3; i++) await cell(page, await target(page)).click()
  await page.getByRole("button", { name: "End", exact: true }).click()
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")

  await page.goto("/stats")
  await page.getByTestId("stats-tab-elements-first-20").click()
  await expect(page.getByTestId("stats-elements-first-20").getByTestId("periodic-table")).toBeVisible()
  await expect(page.getByTestId("stats-elements-first-20").locator('button[data-level="learning"], button[data-level="consolidated"], button[data-level="mastered"]')).not.toHaveCount(0)
})
