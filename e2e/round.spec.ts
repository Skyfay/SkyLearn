import { randomUUID } from "node:crypto"
import type { Page } from "@playwright/test"
import { expect, registerWithPasskey, test } from "./fixtures"

// "Learn now": one round of up to 20 due cards from every topic, answered the way each topic is
// set, then the next round. A card is typed after three right answers in a row.

const DAY = 86_400_000

/** The first `count` item keys of a pack . */
async function packKeys(page: Page, packId: string, count: number) {
  const index = await (await page.request.get("/content/index.json")).json()
  const pack = index.packs.find((p: { id: string }) => p.id === packId)
  const keys: string[] = (await (await page.request.get(pack.file)).json()).items
  return keys.slice(0, count)
}

/** Stores a learn session from 40 days ago, every card right `times` times: all of them are due now. */
async function learnedLongAgo(page: Page, ip: string, packId: string, exerciseId: string, keys: string[], times = 1) {
  const startedAt = Date.now() - 40 * DAY
  const asked = Array.from({ length: times }, () => keys).flat()
  const response = await page.request.post("/api/sessions", {
    headers: { "cf-connecting-ip": ip, "content-type": "application/json" },
    data: {
      id: randomUUID(),
      packId,
      mode: "learn",
      startedAt,
      finishedAt: startedAt + (asked.length + 1) * 5_000,
      locale: "en",
      contentVersion: 1,
      utcOffset: 0,
      answers: asked.map((itemKey, i) => ({ itemKey, exerciseId, module: "multiple-choice", correct: true, rating: 3, givenKey: itemKey, durationMs: 1_000, answeredAt: startedAt + (i + 1) * 5_000 })),
    },
  })
  expect(response.status()).toBe(200)
}

/** Answers every multiple-choice task of the round, right or wrong; tells which exercises came up. */
async function playRound(page: Page) {
  const end = page.getByTestId("round-summary")
  const next = page.getByRole("button", { name: "Next" })
  const open = page.locator('button[data-state="open"]')
  let answers = 0
  for (let step = 0; step < 200; step++) {
    await expect(end.or(next).or(open.first()).first()).toBeVisible()
    if (await end.isVisible()) return answers
    if (await next.isVisible()) {
      await next.click()
      continue
    }
    const flag = /\/flags\/([a-z0-9-]+)\./.exec((await page.locator("section img").first().getAttribute("src", { timeout: 500 }).catch(() => null)) ?? "")?.[1]
    await (flag ? page.locator(`button[data-key="${flag}"][data-state="open"]`) : open.first()).click()
    answers++
  }
  throw new Error("the round did not end")
}

test("learn now asks 20 due cards from all topics, then offers the next round", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  await learnedLongAgo(page, ip, "flags-europe", "flag-to-name", await packKeys(page, "flags-europe", 16))
  await learnedLongAgo(page, ip, "flags-africa", "flag-to-name", await packKeys(page, "flags-africa", 8))

  await page.goto("/dashboard")
  await expect(page.getByTestId("due-count")).toHaveText("24")
  await page.getByTestId("learn-now").click()
  await expect(page).toHaveURL(/\/learn\/round$/)
  await expect(page.getByTestId("session-count")).toHaveText("0 / 20")
  expect(await playRound(page)).toBe(20)
  await expect(page.getByTestId("round-known")).toHaveText("20 of 20 known")
  await expect(page.getByTestId("round-left")).toHaveAttribute("data-left", "4")

  await page.getByTestId("round-next").click()
  await expect(page.getByTestId("session-count")).toHaveText("0 / 4")
  expect(await playRound(page)).toBe(4)
  await expect(page.getByTestId("round-left")).toHaveAttribute("data-left", "0")
  await expect(page.getByTestId("round-next")).toHaveCount(0)
  await page.getByTestId("round-finish").click()
  await expect(page.getByTestId("due-count")).toHaveText("0")

  // Both topics were stored, and the lightning tab lists the topics once nothing is due.
  await page.goto("/learn")
  await expect(page.getByTestId("learn-pack-flags-europe")).toBeVisible()
  await expect(page.getByTestId("learn-pack-flags-africa")).toBeVisible()
})

test("the lightning tab starts the same round, and ending it early keeps the answers", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  await learnedLongAgo(page, ip, "flags-europe", "flag-to-name", await packKeys(page, "flags-europe", 5))
  await page.goto("/learn")
  await expect(page).toHaveURL(/\/learn\/round$/)
  await expect(page.getByTestId("session-count")).toHaveText("0 / 5")
  await page.locator('button[data-state="open"]').first().click()
  await page.getByRole("button", { name: "Next" }).click()
  await page.getByRole("button", { name: "End", exact: true }).click()
  await expect(page.getByTestId("round-summary")).toBeVisible()
  await expect(page.getByTestId("round-known")).toContainText("of 1 known")
  await page.goto("/topics/flags-europe")
  await expect(page.getByTestId("exercise-flag-to-name")).toContainText("4 due")
})

test("a card is typed after three right answers in a row, with the choices one press away", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  const [once, thrice] = await packKeys(page, "flags-europe", 2)
  await learnedLongAgo(page, ip, "flags-europe", "flag-to-name", [thrice], 3)
  await page.goto("/learn/round")
  await expect(page.getByLabel("Your answer")).toBeVisible()
  await page.getByTestId("show-choices").click()
  await expect(page.locator('button[data-state="open"]')).toHaveCount(4)
  // Help counts: the right answer is stored as hard (2), however quick it was.
  const upload = page.waitForRequest((request) => request.url().endsWith("/api/sessions") && request.method() === "POST")
  await page.locator(`button[data-key="${thrice}"]`).click()
  await expect(page.getByTestId("feedback")).toHaveAttribute("data-correct", "true")
  await page.getByRole("button", { name: "Next" }).click()
  expect((await upload).postDataJSON().answers).toEqual([expect.objectContaining({ itemKey: thrice, module: "multiple-choice", correct: true, rating: 2 })])

  // Right only once: still four choices. The topic's own setting wins over that.
  await learnedLongAgo(page, ip, "flags-europe", "flag-to-name", [once])
  await page.goto("/learn/round")
  await expect(page.locator('button[data-state="open"]')).toHaveCount(4)
  await page.goto("/topics/flags-europe")
  await page.getByTestId("answer-type-in").click()
  await page.goto("/learn/round")
  await expect(page.getByLabel("Your answer")).toBeVisible()
})

test("pack settings accept known values only", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  const post = (pack: string, data: unknown) => page.request.post(`/api/pack-settings/${pack}`, { data, headers: { "cf-connecting-ip": ip } })
  expect((await post("no-such-pack", { answer: "auto" })).status()).toBe(404)
  expect((await post("flags-europe", { answer: "guess" })).status()).toBe(400)
  expect((await post("flags-europe", {})).status()).toBe(400)
  expect((await post("flags-europe", { answer: "match" })).status()).toBe(200)
  // Each setting changes on its own.
  expect((await post("flags-europe", { difficulty: "hard" })).status()).toBe(200)
  expect((await (await page.request.get("/api/pack-settings")).json()).settings).toEqual({ "flags-europe": { answer: "match", difficulty: "hard" } })
  await page.context().clearCookies()
  expect((await page.request.get("/api/pack-settings")).status()).toBe(401)
})
