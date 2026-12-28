import type { Page } from "@playwright/test"
import { expect, registerWithPasskey, test } from "./fixtures"

// The "order" module with the planets: putting the board in order, a mistake that comes back in
// a learn session, and answers shared by several items (moons of one planet).

const ORDER = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"]

async function place(page: Page, keys: string[]) {
  for (const key of keys) await page.getByTestId("order-pool").locator(`button[data-key="${key}"]`).click()
  await page.getByTestId("order-check").click()
}

test("a guest puts the planets in order", async ({ page }) => {
  await page.goto("/learn/planets-order?exercise=order-from-sun&mode=practice")
  await expect(page.getByRole("heading", { name: "Order the planets from the Sun outwards" })).toBeVisible()
  // A placed planet goes back with a tap.
  await page.getByTestId("order-pool").locator('button[data-key="venus"]').click()
  await page.getByRole("button", { name: "Take back Venus" }).click()
  await expect(page.getByTestId("order-pool").locator('button[data-key="venus"]')).toBeVisible()
  await place(page, ORDER)
  await expect(page.getByTestId("feedback")).toHaveAttribute("data-correct", "true")
  await page.getByRole("button", { name: "Next" }).click()
  await expect(page.getByTestId("summary")).toContainText("100 %")
})

test("swapped planets are wrong, come back and are stored", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/learn/planets-order?exercise=order-from-sun")
  // Earth and Mars swapped: six right, two wrong.
  await place(page, ["mercury", "venus", "mars", "earth", "jupiter", "saturn", "uranus", "neptune"])
  await expect(page.getByTestId("feedback")).toHaveAttribute("data-correct", "false")
  await expect(page.getByText("6 of 8 in the right place")).toBeVisible()
  await expect(page.getByTestId("order-board").locator('[data-mark="right"]')).toHaveCount(6)
  await expect(page.getByTestId("order-board").locator('[data-mark="wrong"]')).toHaveCount(2)
  await expect(page.getByTestId("order-expected")).toContainText("3. Earth · 4. Mars")
  await page.getByRole("button", { name: "Next" }).click()

  // The two misses come back on a full board; the other planets fill it but are not asked again.
  await expect(page.getByTestId("order-board")).toBeVisible()
  await expect(page.getByTestId("session-count")).toHaveText("8 / 10")
  await place(page, ORDER)
  await page.getByRole("button", { name: "Next" }).click()
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")

  const response = await page.request.get("/api/progress/planets", { headers: { "cf-connecting-ip": ip } })
  const { cards } = (await response.json()) as { cards: { itemKey: string; exerciseId: string; wrongCount: number; correctCount: number }[] }
  expect(cards).toHaveLength(8)
  expect(cards.find((card) => card.itemKey === "earth")).toMatchObject({ exerciseId: "order-from-sun", wrongCount: 1, correctCount: 1 })
  expect(cards.find((card) => card.itemKey === "venus")).toMatchObject({ wrongCount: 0, correctCount: 1 })
})

test("moons of one planet never share the choices", async ({ page }) => {
  await page.goto("/learn/major-moons?exercise=moon-to-planet&mode=practice&answer=multiple-choice")
  for (let step = 0; step < 5; step++) {
    const choices = await page.locator("section button[data-key]").evaluateAll((buttons) => buttons.map((button) => button.lastChild?.textContent ?? ""))
    expect(new Set(choices).size).toBe(choices.length)
    await page.locator("section button[data-key]").first().click()
    await page.getByRole("button", { name: "Next" }).click()
  }
})
