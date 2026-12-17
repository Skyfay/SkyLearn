import { randomUUID } from "node:crypto"
import type { Page } from "@playwright/test"
import { expect, registerWithPasskey, test } from "./fixtures"

// The overview, the statistics page and the gem badges: what is due, the streak, weak spots and
// mix-ups after a session, a gem from a complete time trial of "Flags of Europe", and the
// statistics map of a map pack.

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

  // Statistics show only the topic the learner learns; the rest is one link.
  await page.goto("/stats")
  await expect(page.getByTestId("stat-streak")).toContainText("1 day")
  await expect(page.getByTestId("stat-accuracy")).not.toHaveText("–")
  await expect(page.getByTestId("stat-week")).not.toHaveText("+0")
  await expect(page.getByTestId("streak-line")).toHaveText("Streak 1 · record 1")
  await expect(page.getByTestId("activity").locator("[data-count]:not([data-count='0'])")).toHaveCount(1)
  await expect.poll(async () => Number(await page.getByTestId("forecast-0").getAttribute("data-count"))).toBeGreaterThan(0)
  await expect(page.locator("[role=tab]")).toHaveCount(1)
  await expect(page.getByTestId("stats-tab-flags-europe")).toHaveAttribute("aria-selected", "true")
  await expect(page.getByTestId("stats-more-topics")).toBeVisible()
  // Flags are a grid of level colours; a picked flag shows its level and its usual mix-up.
  const flags = page.getByTestId("stats-flags-europe")
  await expect(flags.locator("button[data-key]")).toHaveCount(46)
  const learning = flags.locator("button[data-level=learning]")
  expect(await learning.count()).toBeGreaterThan(0)
  let mixUp = false
  for (let i = 0; i < (await learning.count()) && !mixUp; i++) {
    await learning.nth(i).click()
    await expect(page.getByTestId("item-detail")).toHaveAttribute("data-level", "learning")
    mixUp = ((await page.getByTestId("item-detail").textContent()) ?? "").includes("often mixed up with")
  }
  expect(mixUp).toBe(true)
  await expect(page.getByTestId("showcase")).toContainText("Finish a time trial")
  await expect(page.getByTestId("showcase-count")).toHaveText("0 of 25 places")
  await expect(page.getByTestId("showcase-flags-europe").getByTestId("gem-flag-to-name-all")).toHaveAttribute("data-tier", "0")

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
  const shelf = page.getByTestId("showcase-flags-europe").getByTestId("gem-flag-to-name-all")
  await expect(shelf).toHaveAttribute("data-tier", "4")
  await expect(shelf.locator("[data-got=true]")).toHaveCount(4)
  await expect(page.getByTestId("showcase-count")).toHaveText("4 of 25 places")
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
  await expect(page.getByTestId("stat-streak")).toHaveText("–")
  await expect(page.getByTestId("stats-empty")).toBeVisible()
  await expect(page.getByTestId("stats-flags-europe")).toHaveCount(0)
})

test("a map pack shows its map coloured by progress, with the details of a tapped country", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  const now = Date.now()
  const answers: [string, boolean, string][] = [
    ["de", true, "de"],
    ["fr", false, "be"],
    ["mt", true, "mt"],
  ]
  const upload = await page.request.post("/api/sessions", {
    data: {
      id: randomUUID(),
      packId: "countries-europe",
      mode: "learn",
      startedAt: now - 10_000,
      finishedAt: now,
      locale: "en",
      contentVersion: 1,
      utcOffset: 0,
      difficulty: "normal",
      answers: answers.map(([itemKey, correct, givenKey], i) => ({
        itemKey,
        exerciseId: "locate-on-map",
        module: "map-tap",
        correct,
        rating: correct ? 3 : 1,
        givenKey,
        attempt: correct ? 1 : 0,
        durationMs: 1_000,
        answeredAt: now - 9_000 + i * 1_000,
      })),
    },
    headers: { "cf-connecting-ip": ip, "content-type": "application/json" },
  })
  expect(upload.status()).toBe(200)

  await page.goto("/stats")
  const panel = page.getByTestId("stats-countries-europe")
  const map = panel.getByTestId("progress-map")
  await expect(map).toBeVisible()
  await expect(map.locator("path[data-key=de]")).toHaveAttribute("data-level", "learning")
  await expect(map.locator("path[data-key=pl]")).toHaveAttribute("data-level", "new")
  await expect(map.locator("circle[data-marker=mt]")).toHaveAttribute("data-level", "learning")
  await expect(panel.getByTestId("level-learning")).toHaveText("3")

  await map.locator("path[data-key=de]").click()
  await expect(page.getByTestId("item-name")).toHaveText("Germany")
  await expect(page.getByTestId("item-recall")).not.toHaveText("–")
  await map.locator("path[data-key=fr]").click()
  await expect(page.getByTestId("item-detail")).toContainText("often mixed up with Belgium")
  // A microstate is a dot, and the dot wins over the country around it.
  await map.locator("circle[data-marker=mt]").click()
  await expect(page.getByTestId("item-name")).toHaveText("Malta")
  await map.locator("path[data-key=pl]").click()
  await expect(page.getByTestId("item-name")).toHaveText("Poland")
  await expect(page.getByTestId("item-detail")).toContainText("never practised")

  await expect(page.getByTestId("showcase-countries-europe").locator("[data-tier]")).toHaveCount(3)
  await expect(page.getByTestId("showcase-count")).toHaveText("0 of 15 places")
})
