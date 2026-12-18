import { readFileSync } from "node:fs"
import type { Page } from "@playwright/test"
import { expect, registerWithPasskey, test } from "./fixtures"

// General knowledge: multiple choice with the question's own wrong answers, estimates, and the
// survival mode with lives and a time limit per question.

const dataset = "content/datasets/general-knowledge"
const items = JSON.parse(readFileSync(`${dataset}/items.json`, "utf8")) as { key: string; value?: number; tolerance?: number }[]
const en = (JSON.parse(readFileSync(`${dataset}/i18n/en.json`, "utf8")) as { items: Record<string, { name: string }> }).items
const valueOf = new Map(Object.entries(en).map(([key, text]) => [text.name, items.find((item) => item.key === key)?.value]))

/** The hearts in the top bar (desktop and phone each have one; one is hidden). */
const lives = (page: Page) => page.getByTestId("lives").filter({ visible: true })

/** Whether the question on screen asks for an estimate (waits until a question is there). */
async function isEstimate(page: Page): Promise<boolean> {
  await expect(page.locator("#estimate:enabled").or(page.locator("section button[data-key]:enabled").first())).toBeVisible()
  return page.locator("#estimate").isVisible()
}

/** Answers the question on screen, right or wrong. */
async function answer(page: Page, right: boolean) {
  const estimate = page.locator("#estimate")
  if (await isEstimate(page)) {
    const question = (await page.locator("section p").first().textContent()) ?? ""
    const value = valueOf.get(question.trim())
    expect(value, question).toBeDefined()
    await estimate.fill(right ? String(value) : String(value! * 100 + 1_000_000))
    await estimate.press("Enter")
  } else {
    // The right choice is the item's key; the wrong ones are its own wrong answers ("#wrong1").
    const choices = page.locator("section button[data-key]")
    await (right ? choices.and(page.locator('button[data-key^="q"]')) : choices.and(page.locator('button[data-key^="#"]')).first()).click()
  }
  await expect(page.getByTestId("feedback")).toHaveAttribute("data-correct", String(right))
}

test("a survival run ends with the last life and keeps its points as the best", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/topics/quiz-literature")
  await page.getByTestId("pack-start").click()
  await page.getByRole("radio", { name: /Survival/ }).click()
  await page.getByTestId("lives-3").click()
  await page.getByTestId("start-survival").click()
  await expect(page).toHaveURL(/format=survival-3/)
  await expect(lives(page)).toHaveAttribute("data-left", "3")
  await expect(page.getByTestId("countdown")).toBeVisible()

  for (const right of [true, false, true, false]) {
    await answer(page, right)
    await page.getByRole("button", { name: "Next" }).click()
  }
  await expect(lives(page)).toHaveAttribute("data-left", "1")
  await answer(page, false)
  await expect(lives(page)).toHaveAttribute("data-left", "0")
  await page.getByRole("button", { name: "Next" }).click()

  const summary = page.getByTestId("summary")
  await expect(summary).toContainText("No lives left.")
  await expect(summary).toContainText("2 / 5")
  await expect(page.getByTestId("best")).toHaveAttribute("data-record", "first")
  // Survival counts points; gems stay with the time trial.
  await expect(page.getByTestId("gem-result")).toBeHidden()
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")
  const { bests } = await (await page.request.get("/api/bests/quiz-literature", { headers: { "cf-connecting-ip": ip } })).json()
  expect(bests).toEqual([expect.objectContaining({ exerciseId: "answer-question", format: "survival-3", difficulty: "", scorePercent: 2 })])
})

test("a question not answered in time costs a life", async ({ page }) => {
  await page.clock.install()
  await page.goto("/learn/quiz-politics?exercise=answer-question&format=survival-5")
  await expect(lives(page)).toHaveAttribute("data-left", "5")
  await page.clock.fastForward(31_000)
  await expect(page.getByTestId("feedback")).toContainText("Time is up.")
  await expect(lives(page)).toHaveAttribute("data-left", "4")
})

test("an estimate earns points by how near it is", async ({ page }) => {
  // Every question of the pack once; answer=estimate asks the ones with a number that way.
  await page.goto("/learn/quiz-history?exercise=answer-question&mode=practice&answer=estimate")
  for (let step = 0; step < 143; step++) {
    if (await isEstimate(page)) break
    await answer(page, true)
    await page.getByRole("button", { name: "Next" }).click()
  }
  const question = ((await page.locator("section p").first().textContent()) ?? "").trim()
  const key = Object.entries(en).find(([, text]) => text.name === question)![0]
  const item = items.find((entry) => entry.key === key)!
  // Twice the tolerance off: half the points.
  await page.locator("#estimate").fill(String(item.value! + 2 * item.tolerance!))
  await page.locator("#estimate").press("Enter")
  await expect(page.getByTestId("feedback")).toHaveAttribute("data-correct", "false")
  await expect(page.getByTestId("feedback")).toContainText("Close: the answer is")
  await expect(page.getByTestId("feedback")).toContainText("50 of 100 points")
})

test("all categories mixed: the time trial asks 50 random questions", async ({ page }) => {
  await page.goto("/topics/quiz-all")
  await page.getByTestId("pack-start").click()
  await page.getByRole("radio", { name: /Time trial/ }).click()
  await expect(page.getByRole("dialog")).toContainText("50 random questions.")
  await page.getByTestId("start-time-trial").click()
  await expect(page.getByTestId("session-count").first()).toHaveText("0 / 50")
  for (let step = 0; step < 50; step++) {
    await answer(page, true)
    await page.getByRole("button", { name: "Next" }).click()
  }
  await expect(page.getByTestId("summary")).toContainText("100 %")
})

test("estimate as the answer asks only the questions with a number", async ({ page }) => {
  await page.goto("/learn/quiz-history?exercise=answer-question&mode=practice&answer=estimate")
  await expect(page.getByTestId("session-count").first()).toHaveText("0 / 17")
  await expect(page.locator("#estimate")).toBeVisible()
})
