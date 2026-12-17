import type { Page } from "@playwright/test"
import { expect, registerWithPasskey, test } from "./fixtures"

// The overview, the statistics page and the gem badges: what is due, the streak, weak spots and
// mix-ups after a session, and a gem from a complete time trial of "Flags of Europe".

test.use({ viewport: { width: 1440, height: 900 } })

const summary = (page: Page) => page.getByTestId("summary")
const feedback = (page: Page) => page.getByTestId("feedback")

async function promptKey(page: Page): Promise<string> {
  const src = await page.locator("section img").first().getAttribute("src")
  return /\/flags\/([a-z0-9-]+)\./.exec(src ?? "")![1]
}

/** Plays a multiple-choice session to the end, answering the first `miss` tasks wrong. */
async function playChoices(page: Page, miss = 0): Promise<number> {
  let asked = 0
  for (let step = 0; step < 120; step++) {
    if (await summary(page).isVisible()) return asked
    if (await feedback(page).isVisible()) {
      await page.getByRole("button", { name: "Next" }).click()
      continue
    }
    const key = await promptKey(page)
    asked++
    if (miss > 0) {
      miss--
      await page.locator(`button[data-state="open"]:not([data-key="${key}"])`).first().click()
    } else {
      await page.locator(`button[data-key="${key}"][data-state="open"]`).click()
    }
    await expect(page.locator(`button[data-key="${key}"][data-state="open"]`)).toHaveCount(0)
  }
  throw new Error("the session did not end")
}

test("the overview and statistics follow a learner's sessions and gems", async ({ page, uid }) => {
  await registerWithPasskey(page, uid())

  // A new account: nothing due, no streak, no weak spots, no gems.
  await page.goto("/dashboard")
  await expect(page.getByTestId("due-count")).toHaveText("0")
  await expect(page.getByTestId("streak")).toHaveText("0 days")
  await expect(page.getByTestId("weak-spots")).toContainText("No weak spots yet")
  await expect(page.getByTestId("topic-geography").getByTestId("topic-percent")).toHaveText("0%")
  await expect(page.getByTestId("topic-geography").locator("[data-gem]")).toHaveAttribute("data-gem", "0")

  // A learn session with two mistakes.
  await page.goto("/learn/flags-europe?answer=multiple-choice")
  await playChoices(page, 2)
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")
  await expect(page.getByTestId("gem-result")).toHaveCount(0)

  await page.goto("/dashboard")
  await expect(page.getByTestId("streak")).toHaveText("1 day")
  await expect(page.getByTestId("weak-spots").locator("span.rounded-full")).toHaveCount(2)
  await expect(page.getByTestId("due-count")).not.toHaveText("–")

  await page.goto("/stats")
  await expect(page.getByTestId("stat-answers")).not.toHaveText("–")
  await expect(page.getByTestId("stat-streak")).toContainText("1 day")
  await expect(page.getByTestId("confusions").locator("li")).toHaveCount(2)
  await expect(page.getByTestId("confusions")).toContainText("taken for")
  await expect(page.getByTestId("treasure")).toContainText("Finish a time trial")
  await expect(page.getByTestId("stats-flags-europe").getByTestId("gem-flag-to-name-all")).toHaveAttribute("data-tier", "0")

  // A complete time trial with three misses: 43 of 46 is 93.5 %, a ruby.
  await page.goto("/topics/flags-europe")
  await page.getByTestId("pack-start").click()
  await page.getByRole("radio", { name: /Time trial/ }).click()
  await expect(page.getByTestId("start-time-trial")).toHaveText("Start time trial")
  await page.goto("/learn/flags-europe?exercise=flag-to-name&answer=multiple-choice&format=time-trial")
  await playChoices(page, 3)
  await expect(page.getByTestId("best")).toHaveAttribute("data-record", "first")
  const gem = page.getByTestId("gem-result")
  await expect(gem).toHaveAttribute("data-tier", "4")
  await expect(gem).toHaveAttribute("data-new", "true")
  await expect(gem).toContainText("Ruby for Flags of Europe")
  await expect(gem).toContainText("6.5 % more for Diamond")
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")

  await page.goto("/stats")
  await expect(page.getByTestId("stats-flags-europe").getByTestId("gem-flag-to-name-all")).toHaveAttribute("data-tier", "4")
  await expect(page.getByTestId("treasure").locator("[data-gem]")).toHaveCount(1)
  await page.goto("/dashboard")
  await expect(page.getByTestId("topic-geography").locator("[data-gem]")).toHaveAttribute("data-gem", "4")
})

test("guests see their progress but no streak or gems", async ({ page }) => {
  await page.goto("/dashboard")
  await expect(page.getByRole("heading", { name: "Welcome to SkyLearn" })).toBeVisible()
  await expect(page.getByText("Sign in to keep statistics")).toBeVisible()
  await expect(page.getByTestId("streak")).toHaveText("–")
  await expect(page.getByTestId("due-count")).toHaveText("0")
  await page.goto("/stats")
  await expect(page.getByTestId("stat-answers")).toHaveText("–")
  await expect(page.getByTestId("stats-flags-europe")).toBeVisible()
})
