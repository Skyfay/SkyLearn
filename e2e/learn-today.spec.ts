import { randomUUID } from "node:crypto"
import { expect, registerWithPasskey, test } from "./fixtures"

// "Learn today" holds only the packs a learner is learning: a pack joins once it is started, and
// the switch on the pack page adds or removes it (stored per account, for guests in the browser).

test.use({ viewport: { width: 1440, height: 900 } })

/** A short learn session of one pack, every answer right. */
function session(packId: string, exerciseId: string, keys: string[]) {
  const now = Date.now()
  return {
    id: randomUUID(),
    packId,
    mode: "learn",
    startedAt: now - 10_000,
    finishedAt: now,
    locale: "en",
    contentVersion: 1,
    utcOffset: 0,
    answers: keys.map((key, i) => ({
      itemKey: key,
      exerciseId,
      module: "multiple-choice",
      correct: true,
      rating: 3,
      givenKey: key,
      durationMs: 1_000,
      answeredAt: now - 9_000 + i * 1_000,
    })),
  }
}

test("a pack joins Learn today when started or switched on, and leaves when switched off", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())

  // A new account learns nothing yet.
  await page.goto("/learn")
  await expect(page.getByTestId("learn-empty")).toBeVisible()
  await expect(page.locator("[data-testid^=learn-pack-]")).toHaveCount(0)

  // Switched on before starting it.
  await page.goto("/topics/flags-africa")
  await page.getByRole("button", { name: "More options" }).click()
  const toggle = page.getByTestId("pack-learn-today")
  await expect(toggle).not.toBeChecked()
  await toggle.click()
  await expect(toggle).toBeChecked()
  await page.goto("/learn")
  await expect(page.locator("[data-testid^=learn-pack-]")).toHaveCount(1)
  await expect(page.getByTestId("learn-pack-flags-africa")).toBeVisible()

  // Starting another pack adds it by itself.
  const upload = await page.request.post("/api/sessions", {
    data: session("flags-europe", "flag-to-name", ["ch", "de"]),
    headers: { "cf-connecting-ip": ip, "content-type": "application/json" },
  })
  expect(upload.status()).toBe(200)
  await page.reload()
  await expect(page.locator("[data-testid^=learn-pack-]")).toHaveCount(2)
  await expect(page.getByTestId("learn-pack-flags-europe")).toBeVisible()

  // Removed from the list, it stays out after a reload; its page shows the switch off.
  await page.getByTestId("learn-remove-flags-europe").click()
  await expect(page.getByTestId("learn-pack-flags-europe")).toHaveCount(0)
  await page.reload()
  await expect(page.getByTestId("learn-pack-flags-africa")).toBeVisible()
  await expect(page.getByTestId("learn-pack-flags-europe")).toHaveCount(0)
  await page.goto("/topics/flags-europe")
  await page.getByRole("button", { name: "More options" }).click()
  await expect(page.getByTestId("pack-learn-today")).not.toBeChecked()

  // The overview counts only what is in Learn today: flags-africa has nothing due.
  await page.goto("/dashboard")
  await expect(page.getByTestId("due-count")).toHaveText("0")

  // Switched off on its page, flags-africa leaves too.
  await page.goto("/topics/flags-africa")
  await page.getByRole("button", { name: "More options" }).click()
  await page.getByTestId("pack-learn-today").click()
  await expect(page.getByTestId("pack-learn-today")).not.toBeChecked()
  await page.goto("/learn")
  await expect(page.getByTestId("learn-empty")).toBeVisible()
})

test("a guest's choice stays in the browser and moves to the new account", async ({ page, uid }) => {
  await page.goto("/topics/capitals-europe")
  await page.getByRole("button", { name: "More options" }).click()
  await page.getByTestId("pack-learn-today").click()
  await expect(page.getByTestId("pack-learn-today")).toBeChecked()
  await page.goto("/learn")
  await expect(page.getByTestId("learn-pack-capitals-europe")).toBeVisible()
  await page.reload()
  await expect(page.getByTestId("learn-pack-capitals-europe")).toBeVisible()

  await registerWithPasskey(page, uid())
  await page.goto("/learn")
  await expect(page.getByTestId("learn-pack-capitals-europe")).toBeVisible()
  await expect.poll(() => page.evaluate(() => localStorage.getItem("skylearn.learn-today.guest"))).toBeNull()
  const selection = await (await page.request.get("/api/learn-today")).json()
  expect(selection.choices).toEqual({ "capitals-europe": true })
})
