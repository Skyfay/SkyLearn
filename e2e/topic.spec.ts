import { expect, test } from "./fixtures"

test("the topic page starts everything from one dialog", async ({ page }) => {
  await page.goto("/topics/flags-europe")
  await expect(page.getByTestId("level-new")).toHaveText("46")
  await expect(page.getByTestId("pack-mastered")).toHaveText("0 %")

  await page.getByTestId("pack-start").click()
  const dialog = page.getByRole("dialog", { name: "How do you want to start?" })
  await expect(dialog.getByRole("radio", { name: /Learn/ })).toHaveAttribute("aria-checked", "true")
  await dialog.getByRole("radio", { name: /Practice all/ }).click()
  await expect(dialog.getByTestId("start-practice")).toHaveText("Practise all 46")

  // Options hold the answer mode; the summary shows the pick.
  await dialog.getByRole("button", { name: "Options" }).click()
  await dialog.getByRole("radiogroup", { name: "Answer" }).getByRole("radio", { name: "Type" }).click()
  await expect(dialog.getByRole("button", { name: "Options" })).toContainText("Type")
  await dialog.getByTestId("start-practice").click()
  await expect(page).toHaveURL(/mode=practice/)
  await expect(page).toHaveURL(/answer=type-in/)
})

test("a map topic offers difficulties, and phones get a bottom sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/topics/countries-europe")
  await expect(page.getByTestId("pack-start")).toBeHidden()
  await page.getByTestId("pack-start-mobile").click()
  const dialog = page.getByRole("dialog", { name: "How do you want to start?" })
  // A bottom sheet: it ends at the bottom edge of the screen.
  await expect.poll(async () => Math.round(((b) => b.y + b.height)((await dialog.boundingBox())!))).toBe(844)

  await dialog.getByRole("button", { name: "Options" }).click()
  await expect(dialog.getByRole("radiogroup", { name: "Answer" })).toHaveCount(0)
  await dialog.getByRole("radiogroup", { name: "Difficulty" }).getByRole("radio", { name: "Easy" }).click()
  await dialog.getByTestId("start-learn").click()
  await expect(page).toHaveURL(/difficulty=easy/)
})
