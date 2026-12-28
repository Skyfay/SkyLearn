import { randomUUID } from "node:crypto"
import type { Page } from "@playwright/test"
import { expect, registerWithPasskey, test } from "./fixtures"

// The map exercise of "Countries of Europe": tapping countries (dots for microstates), three tries
// per country, the difficulty levels, touch confirmation, and the time trial with its best run.

test.use({ viewport: { width: 1440, height: 900 } })

const target = (page: Page) => page.getByTestId("map-target")
const summary = (page: Page) => page.getByTestId("summary")
const shape = (page: Page, key: string) => page.locator(`[data-testid="map"] path[data-key="${key}"]`)

/** Screen position of a country's label point (inside the country; a microstate's dot). */
async function pointOf(page: Page, key: string): Promise<[number, number]> {
  return shape(page, key).evaluate((el) => {
    const path = el as SVGPathElement
    const m = path.getScreenCTM()!
    const x = Number(path.dataset.x)
    const y = Number(path.dataset.y)
    return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f] as [number, number]
  })
}

async function clickCountry(page: Page, key: string) {
  const [x, y] = await pointOf(page, key)
  await page.mouse.click(x, y)
}

async function targetKey(page: Page): Promise<string> {
  return (await target(page).getAttribute("data-key"))!
}

/** A country that can be picked now and is not the one asked for. */
async function wrongCountry(page: Page): Promise<string> {
  const asked = await targetKey(page)
  for (const key of ["is", "pt", "no", "fi", "ua", "pl", "es", "se", "ie", "gr", "fr", "de"]) {
    if (key !== asked && (await shape(page, key).getAttribute("data-state")) === "open") return key
  }
  throw new Error("no open country left")
}

/** Answers every task right until the summary shows. Returns how many were answered. */
async function playToEnd(page: Page): Promise<number> {
  for (let step = 0; step < 120; step++) {
    if (await summary(page).isVisible()) return step
    const key = await targetKey(page)
    await clickCountry(page, key)
    await expect(target(page)).not.toHaveAttribute("data-key", key, { timeout: 2_000 }).catch(() => undefined)
  }
  throw new Error("the session did not end")
}

test("a guest finds countries on the easy map; misses cost tries and come back", async ({ page }) => {
  await page.goto("/learn/countries-europe?exercise=locate-on-map&difficulty=easy")
  await expect(page.getByText("Find", { exact: true })).toBeVisible()

  // Right on the first try: green and named for a moment.
  const first = await targetKey(page)
  await clickCountry(page, first)
  await expect(target(page)).not.toHaveAttribute("data-key", first)
  await expect(shape(page, first)).toHaveAttribute("data-state", "found")
  await expect(page.locator('[data-testid="map"] text')).toHaveCount(1)
  // Missed countries come back while learning, so no mark stays that could give them away.
  await expect(shape(page, first)).toHaveAttribute("data-state", "open")
  await expect(page.locator('[data-testid="map"] text')).toHaveCount(0)

  // Two misses, then found: late (yellow). Each miss names the country that was hit.
  const second = await targetKey(page)
  const wrong = await wrongCountry(page)
  await clickCountry(page, wrong)
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "2")
  await expect(page.getByTestId("map-hint")).toContainText("That is")
  await expect(page.locator(`[data-testid="map"] [data-cross="${wrong}"]`)).toHaveCount(1)
  // The right click comes before the red flash of the miss is over: the flash ends with it.
  const missed = await wrongCountry(page)
  await clickCountry(page, missed)
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "1")
  await expect(shape(page, missed)).toHaveAttribute("data-state", "wrong")
  await clickCountry(page, second)
  await expect(target(page)).not.toHaveAttribute("data-key", second)
  await expect(shape(page, second)).toHaveAttribute("data-state", "late")
  await expect(shape(page, missed)).toHaveAttribute("data-state", "open")

  // Three misses: the country stays marked, and only a click on it moves on. It counts as missed.
  const third = await targetKey(page)
  for (let i = 0; i < 3; i++) await clickCountry(page, await wrongCountry(page))
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "0")
  await expect(shape(page, third)).toHaveAttribute("data-state", "revealed")
  await expect(page.getByTestId("map-hint")).toContainText("is here. Pick it to go on.")
  await expect(page.getByTestId("session-count")).toHaveText("3 / 12")
  // Any other country does nothing now.
  await clickCountry(page, await wrongCountry(page))
  await page.waitForTimeout(300)
  await expect(target(page)).toHaveAttribute("data-key", third)
  await expect(shape(page, third)).toHaveAttribute("data-state", "revealed")
  await clickCountry(page, third)
  await expect(target(page)).not.toHaveAttribute("data-key", third)
  await expect(shape(page, third)).toHaveAttribute("data-state", "failed")
  await expect(shape(page, third)).toHaveAttribute("data-state", "open")
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "3")
  await expect(page.getByTestId("map-hint")).toBeHidden()
  await expect(page.getByTestId("session-count")).toHaveText("3 / 12")

  // A tap on the open sea is no answer.
  const now = await targetKey(page)
  const [x, y] = await pointOf(page, "is")
  await page.mouse.click(x - 120, y + 160)
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "3")
  await expect(target(page)).toHaveAttribute("data-key", now)

  // The two missed countries come back later in the session.
  const answered = await playToEnd(page)
  expect(answered).toBe(10 - 3 + 2)
  // 7 + 1 found first try, 0.25 for the third try, 0 for the missed one: 82.5 %.
  await expect(summary(page)).toContainText("82.5 %")
  await expect(page.getByTestId("guest-save")).toBeVisible()
})

test("the mouse highlights a microstate's dot, not the country around it, and carries the prompt", async ({ page }) => {
  await page.goto("/learn/countries-europe?exercise=locate-on-map&difficulty=hard")
  await expect(target(page)).toBeVisible()
  const dot = page.locator('[data-testid="map"] circle[data-marker="va"]')

  await page.mouse.move(...(await pointOf(page, "va")))
  await expect(dot).toHaveAttribute("data-hover", "true")
  await expect(shape(page, "it")).not.toHaveAttribute("data-hover")

  await page.mouse.move(...(await pointOf(page, "it")))
  await expect(shape(page, "it")).toHaveAttribute("data-hover", "true")
  await expect(dot).not.toHaveAttribute("data-hover")

  // The prompt follows the mouse with the name and flag of the country asked for, and hides off the map.
  const cursor = page.getByTestId("map-cursor")
  await expect(cursor).toHaveAttribute("data-shown", "true")
  await expect(cursor).toContainText((await target(page).textContent())!)
  await expect(cursor.locator("img")).toHaveAttribute("src", /\/flags\//)
  await expect(page.getByTestId("map-target").locator("xpath=../..").locator("img")).toBeVisible()
  await page.mouse.move(5, 5)
  await expect(cursor).toHaveAttribute("data-shown", "false")
})

test("hard marks nothing, and a time trial keeps the best run", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/topics/countries-europe")
  await expect(page.getByTestId("pack-best")).toHaveText("No run yet")
  await page.getByTestId("difficulty-hard").click()
  await page.getByTestId("start-time-trial").click()
  await expect(page.getByTestId("session-count")).toHaveText("0 / 46")

  // Every country once, the microstates through their dots.
  const asked: string[] = []
  for (let i = 0; i < 46; i++) {
    const key = await targetKey(page)
    asked.push(key)
    await clickCountry(page, key)
    if (i === 0) await expect(shape(page, key)).toHaveAttribute("data-state", "open")
    if (i < 45) await expect(target(page)).not.toHaveAttribute("data-key", key)
  }
  // The last answer stays on the map for a moment (marked even on hard) before the summary.
  const last = asked[45]
  await expect(shape(page, last)).toHaveAttribute("data-state", "found")
  await expect(page.getByTestId("map-hint")).toContainText("That is")
  await expect(page.getByTestId("session-count")).toHaveText("46 / 46")
  await expect(summary(page)).toBeHidden()
  expect(new Set(asked).size).toBe(46)
  expect(asked).toEqual(expect.arrayContaining(["va", "sm", "mc", "li", "ad", "mt", "xk"]))
  await expect(summary(page)).toContainText("100 %")
  await expect(page.getByTestId("best")).toHaveAttribute("data-record", "first")
  await expect(page.getByTestId("gem-result")).toHaveAttribute("data-tier", "5")
  await expect(page.getByTestId("gem-result")).toHaveAttribute("data-new", "true")
  await expect(page.getByTestId("gem-result")).toContainText("The best gem there is.")
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")

  const bests = async () => (await (await page.request.get("/api/bests/countries-europe", { headers: { "cf-connecting-ip": ip } })).json()).bests
  const [best] = await bests()
  expect(best).toMatchObject({ exerciseId: "locate-on-map", format: "time-trial", difficulty: "hard", scorePercent: 100 })

  // A second run with one country found on the second try does not replace it.
  await page.getByRole("button", { name: "Keep learning" }).click()
  await expect(page.getByTestId("session-count")).toHaveText("0 / 46")
  await clickCountry(page, await wrongCountry(page))
  for (let i = 0; i < 46; i++) {
    const key = await targetKey(page)
    await clickCountry(page, key)
    if (i < 45) await expect(target(page)).not.toHaveAttribute("data-key", key)
  }
  await expect(summary(page)).toContainText("98.9 %")
  await expect(page.getByTestId("best")).toHaveAttribute("data-record", "kept")
  // The diamond stays; a weaker run earns nothing new.
  await expect(page.getByTestId("gem-result")).toHaveAttribute("data-tier", "5")
  await expect(page.getByTestId("gem-result")).toHaveAttribute("data-new", "false")
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")
  expect(await bests()).toEqual([best])

  await page.goto("/topics/countries-europe")
  await expect(page.getByTestId("pack-best")).toContainText("Hard 100 %")
  await expect(page.getByTestId("pack-gems").locator("[data-gem]")).toHaveCount(3)
  await expect(page.getByTestId("pack-gems").locator('[data-gem="5"]')).toHaveCount(1)
})

test("going through all countries once keeps the marks", async ({ page }) => {
  await page.goto("/learn/countries-europe?exercise=locate-on-map&mode=practice")
  const asked: string[] = []
  for (let i = 0; i < 3; i++) {
    const key = await targetKey(page)
    asked.push(key)
    await clickCountry(page, key)
    await expect(target(page)).not.toHaveAttribute("data-key", key)
  }
  await page.waitForTimeout(1_500)
  for (const key of asked) await expect(shape(page, key)).toHaveAttribute("data-state", "found")
})

test("on a touch screen the first tap marks a country and the second confirms it", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "en-US" })
  const page = await context.newPage()
  await page.goto("/learn/countries-europe?exercise=locate-on-map")
  const asked = await targetKey(page)
  // Germany is in view on a phone; pick another country if Germany is the one asked.
  const key = asked === "de" ? "pl" : "de"
  const [x, y] = await pointOf(page, key)
  await page.touchscreen.tap(x, y)
  await expect(shape(page, key)).toHaveAttribute("data-state", "selected")
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "3")
  await page.getByTestId("map-confirm").click()
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "2")
  await expect(page.getByTestId("map-confirm")).toBeHidden()

  // Tapping the same country twice confirms as well.
  const other = key === "de" ? "fr" : "it"
  const point = await pointOf(page, other === asked ? "at" : other)
  await page.touchscreen.tap(...point)
  await page.waitForTimeout(400)
  await page.touchscreen.tap(...point)
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "1")

  // After the third miss one tap on the marked country moves on, without the confirm step.
  await page.touchscreen.tap(...point)
  await page.waitForTimeout(400)
  await page.touchscreen.tap(...point)
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "0")
  await expect(shape(page, asked)).toHaveAttribute("data-state", "revealed")
  await bringIntoView(page, asked)
  await page.touchscreen.tap(...(await pointOf(page, asked)))
  await expect(page.getByTestId("map-confirm")).toBeHidden()
  await expect(target(page)).not.toHaveAttribute("data-key", asked)
  await expect(page.getByTestId("map-tries")).toHaveAttribute("data-left", "3")
  await context.close()
})

/** Drags the map with the mouse until a country's label point is in the middle of the map. */
async function bringIntoView(page: Page, key: string) {
  const box = (await page.getByTestId("map").boundingBox())!
  const [cx, cy] = [box.x + box.width / 2, box.y + box.height / 2]
  for (let i = 0; i < 4; i++) {
    const [x, y] = await pointOf(page, key)
    if (x > box.x + 40 && x < box.x + box.width - 40 && y > box.y + 40 && y < box.y + box.height - 80) return
    await page.mouse.move(cx, cy)
    await page.mouse.down()
    await page.mouse.move(cx + (cx - x) / 2, cy + (cy - y) / 2, { steps: 8 })
    await page.mouse.move(cx + (cx - x), cy + (cy - y), { steps: 8 })
    await page.mouse.up()
  }
}

test("map answers are checked on upload", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  const now = Date.now()
  const body = (answer: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    packId: "countries-europe",
    mode: "learn",
    startedAt: now - 10_000,
    finishedAt: now - 1_000,
    locale: "en",
    contentVersion: 2,
    utcOffset: 60,
    difficulty: "normal",
    ...extra,
    answers: [{ itemKey: "ro", exerciseId: "locate-on-map", module: "map-tap", correct: true, rating: 3, givenKey: null, durationMs: 2_500, answeredAt: now - 2_000, attempt: 1, ...answer }],
  })
  const post = (data: unknown) => page.request.post("/api/sessions", { data, headers: { "cf-connecting-ip": ip, "content-type": "application/json" } })
  expect((await post(body({}))).status()).toBe(200)
  expect((await post(body({ correct: false, rating: 1, attempt: 2, givenKey: "md" }))).status()).toBe(200)
  // Found on the second try is not correct; no try at all is not a map answer.
  expect((await post(body({ attempt: 2 }))).status()).toBe(422)
  expect((await post(body({ attempt: undefined }))).status()).toBe(422)
  // Easy never rates Easy (4); a time trial is never a learn session.
  expect((await post(body({ rating: 4, durationMs: 1_000 }, { difficulty: "easy" }))).status()).toBe(422)
  expect((await post(body({}, { format: "time-trial" }))).status()).toBe(422)
  // An incomplete time trial is stored but is no best.
  expect((await post(body({}, { mode: "practice", format: "time-trial" }))).status()).toBe(200)
  const bests = await (await page.request.get("/api/bests/countries-europe", { headers: { "cf-connecting-ip": ip } })).json()
  expect(bests.bests).toEqual([])
})

test("survival on the map: a miss costs a life and shows the country, the last life ends the run", async ({ page }) => {
  await page.goto("/learn/countries-europe?exercise=locate-on-map&format=survival-3")
  const lives = page.getByTestId("lives").filter({ visible: true })
  await expect(lives).toHaveAttribute("data-left", "3")
  await expect(page.getByTestId("countdown")).toBeVisible()

  // Right on the first tap keeps the life.
  const first = await targetKey(page)
  await clickCountry(page, first)
  await expect(target(page)).not.toHaveAttribute("data-key", first)
  await expect(lives).toHaveAttribute("data-left", "3")

  for (let left = 2; left >= 0; left--) {
    // One miss: the life is gone, the country is marked and has to be tapped to go on.
    const asked = await targetKey(page)
    await clickCountry(page, await wrongCountry(page))
    await expect(lives).toHaveAttribute("data-left", String(left))
    await expect(shape(page, asked)).toHaveAttribute("data-state", "revealed")
    await clickCountry(page, asked)
  }
  await expect(summary(page)).toContainText("No lives left.")
  await expect(summary(page)).toContainText("1 / 4")
})
