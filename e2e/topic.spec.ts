import { expect, registerWithPasskey, test } from "./fixtures"

// The topic page: every exercise and game starts with one press, and the answer and difficulty
// picked there are kept for the topic.

test("the topic page starts exercises and games with one press", async ({ page }) => {
  await page.goto("/topics/flags-europe")
  await expect(page.getByTestId("level-new")).toHaveText("46")
  await page.getByTestId("exercise-name-to-flag").click()
  await expect(page).toHaveURL(/exercise=name-to-flag/)
  await expect(page.getByTestId("session-count")).toHaveText("0 / 10")

  await page.goto("/topics/flags-europe")
  await expect(page.getByTestId("start-practice")).toHaveText("Go through all 46")
  await page.getByTestId("play-name-to-flag").click()
  await page.getByTestId("start-practice").click()
  await expect(page).toHaveURL(/exercise=name-to-flag/)
  await expect(page).toHaveURL(/mode=practice/)
  await expect(page.getByTestId("session-count")).toHaveText("0 / 46")
})

test("a topic remembers the answer, for guests and in the account they create", async ({ page, uid }) => {
  await page.goto("/topics/flags-europe")
  await expect(page.getByTestId("answer-auto")).toHaveAttribute("aria-checked", "true")
  await page.getByTestId("answer-type-in").click()
  await page.getByTestId("exercise-flag-to-name").click()
  await expect(page.getByLabel("Your answer")).toBeVisible()
  // Only this topic: another one keeps the default.
  await page.goto("/topics/flags-africa")
  await expect(page.getByTestId("answer-auto")).toHaveAttribute("aria-checked", "true")

  await registerWithPasskey(page, uid())
  await page.goto("/topics/flags-europe")
  await expect(page.getByTestId("answer-type-in")).toHaveAttribute("aria-checked", "true")
  await expect.poll(() => page.evaluate(() => localStorage.getItem("skylearn.pack-settings.guest"))).toBeNull()
  const saved = page.waitForResponse((response) => response.url().endsWith("/api/pack-settings/flags-europe") && response.ok())
  await page.getByTestId("answer-multiple-choice").click()
  await saved
  expect((await (await page.request.get("/api/pack-settings")).json()).settings).toEqual({ "flags-europe": { answer: "multiple-choice" } })
  await page.reload()
  await expect(page.getByTestId("answer-multiple-choice")).toHaveAttribute("aria-checked", "true")
})

test("a map topic offers difficulties and remembers the pick", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto("/topics/countries-europe")
  await expect(page.getByRole("radiogroup", { name: "How you answer" })).toHaveCount(0)
  await expect(page.getByTestId("difficulty-normal")).toHaveAttribute("aria-checked", "true")
  await page.getByTestId("difficulty-easy").click()
  await page.reload()
  await expect(page.getByTestId("difficulty-easy")).toHaveAttribute("aria-checked", "true")
  // Nothing sticks out sideways on a phone.
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})
