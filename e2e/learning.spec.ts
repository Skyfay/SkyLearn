import { randomUUID } from "node:crypto"
import type { APIRequestContext, Page } from "@playwright/test"
import { countDailyAnswers, expect, registerWithPasskey, registerWithPassword, signInWithPassword, signOut, test } from "./fixtures"

// Learning sessions of the "Flags of Europe" pack: guest mode, the three answer modules, the
// upload (idempotent, checked, card states computed by the server) and the guest's result moving
// into a new account.

interface Item {
  key: string
  name: string
}

/** The English names of the pack's items, read from the content the app loads. */
async function packItems(request: APIRequestContext): Promise<Item[]> {
  const index = await (await request.get("/content/index.json")).json()
  const pack = index.packs.find((p: { id: string }) => p.id === "flags-europe")
  const keys: string[] = (await (await request.get(pack.file)).json()).items
  const dataset = await (await request.get(index.datasets.countries.files.en)).json()
  const byKey = new Map<string, Item>(dataset.items.map((item: Item) => [item.key, item]))
  return keys.map((key) => byKey.get(key)!)
}

/** The item the current task asks about: the prompt flag's file is named after its key. */
async function promptKey(page: Page): Promise<string> {
  const src = await page.locator("section img").first().getAttribute("src")
  return /\/flags\/([a-z0-9-]+)\./.exec(src ?? "")![1]
}

const summary = (page: Page) => page.getByTestId("summary")
const feedback = (page: Page) => page.getByTestId("feedback")

/**
 * Plays a multiple-choice session (flag to name) to the end. `miss` answers that many tasks
 * wrong first. Returns the keys that were asked, in order.
 */
async function playChoices(page: Page, miss = 0): Promise<string[]> {
  const asked: string[] = []
  for (let step = 0; step < 80; step++) {
    if (await summary(page).isVisible()) return asked
    if (await feedback(page).isVisible()) {
      await page.getByRole("button", { name: "Next" }).click()
      continue
    }
    const key = await promptKey(page)
    asked.push(key)
    if (miss > 0) {
      miss--
      await page.locator(`button[data-state="open"]:not([data-key="${key}"])`).first().click()
      await expect(feedback(page)).toHaveAttribute("data-correct", "false")
      await expect(page.locator('button[data-state="wrong"] [data-mark="wrong"]')).toBeVisible()
      await expect(page.locator(`button[data-key="${key}"] [data-mark="right"]`)).toBeVisible()
    } else {
      await page.locator(`button[data-key="${key}"][data-state="open"]`).click()
      await expect(feedback(page)).toHaveAttribute("data-correct", "true")
    }
  }
  throw new Error("the session did not end")
}

async function progress(page: Page, ip: string) {
  const response = await page.request.get("/api/progress/countries", { headers: { "cf-connecting-ip": ip } })
  expect(response.status()).toBe(200)
  return (await response.json()) as { cards: { itemKey: string; exerciseId: string; reps: number; wrongCount: number; correctCount: number; state: number; due: number; lastAnsweredAt: number }[] }
}

function upload(page: Page, ip: string, body: unknown) {
  return page.request.post("/api/sessions", { data: body, headers: { "cf-connecting-ip": ip, "content-type": "application/json" } })
}

function sessionBody(answers: { itemKey: string; correct: boolean; at: number }[], id = randomUUID(), mode: "learn" | "practice" = "learn") {
  const startedAt = Math.min(...answers.map((a) => a.at)) - 2_000
  return {
    id,
    packId: "flags-europe",
    mode,
    startedAt,
    finishedAt: Math.max(...answers.map((a) => a.at)),
    locale: "en",
    contentVersion: 1,
    utcOffset: 60,
    answers: answers.map((a) => ({
      itemKey: a.itemKey,
      exerciseId: "flag-to-name",
      module: "multiple-choice",
      correct: a.correct,
      rating: a.correct ? 3 : 1,
      givenKey: a.correct ? a.itemKey : "td",
      durationMs: 1_500,
      answeredAt: a.at,
    })),
  }
}

test("a guest plays a session; nothing is stored and the end offers an account", async ({ page }) => {
  const uploads: string[] = []
  page.on("request", (request) => {
    if (request.url().includes("/api/sessions")) uploads.push(request.url())
  })
  await page.goto("/learn/flags-europe?answer=multiple-choice")
  await expect(page.getByRole("heading", { name: "Which country is this?" })).toBeVisible()
  const asked = await playChoices(page)
  expect(asked).toHaveLength(10)
  await expect(summary(page)).toContainText("100 %")
  await expect(page.getByTestId("guest-save")).toContainText("Do you want to keep your result?")
  expect(uploads).toEqual([])
})

test("the feedback names the flag's official aspect ratio, and flag packs list it in a column", async ({ page, request }) => {
  const index = await (await request.get("/content/index.json")).json()
  const dataset = await (await request.get(index.datasets.countries.files.en)).json()
  const aspects = new Map<string, string>(dataset.items.map((item: { key: string; flagAspect: string }) => [item.key, item.flagAspect]))
  await page.goto("/learn/flags-europe?answer=multiple-choice&mode=practice")
  const key = await promptKey(page)
  await page.locator(`button[data-key="${key}"][data-state="open"]`).click()
  await expect(page.getByTestId("feedback-aspect")).toContainText(`aspect ratio ${aspects.get(key)}`)

  await page.goto("/topics/flags-europe")
  await expect(page.getByRole("columnheader", { name: "Aspect ratio" })).toBeVisible()
  await expect(page.getByRole("row", { name: /Switzerland/ })).toContainText("1:1")
  // Countries on the map and capitals do not ask about the flag: no column there.
  await page.goto("/topics/countries-europe")
  await expect(page.getByRole("columnheader", { name: "Item" })).toBeVisible()
  await expect(page.getByRole("columnheader", { name: "Aspect ratio" })).toHaveCount(0)
})

test("a missed card comes back in the same session, and the result is saved", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/learn/flags-europe?answer=multiple-choice")
  const asked = await playChoices(page, 1)
  // Ten new cards, the first one missed and asked again three tasks later.
  expect(asked).toHaveLength(11)
  expect(asked[4]).toBe(asked[0])
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")

  const { cards } = await progress(page, ip)
  expect(cards).toHaveLength(10)
  const missed = cards.find((card) => card.itemKey === asked[0])!
  expect(missed).toMatchObject({ exerciseId: "flag-to-name", wrongCount: 1, correctCount: 1, reps: 2 })
  for (const card of cards.filter((c) => c.itemKey !== asked[0])) {
    expect(card).toMatchObject({ reps: 1, state: 2, wrongCount: 0 })
    expect(card.due).toBeGreaterThan(Date.now() + 86_400_000)
  }

  // The topic page shows the new state.
  await page.goto("/topics/flags-europe")
  await expect(page.getByTestId("level-new")).toHaveText("36")
})

test("typing and matching work and count as answers", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  const items = await packItems(page.request)
  const nameOf = (key: string) => items.find((item) => item.key === key)!.name

  await page.goto("/learn/flags-europe?answer=type-in")
  const first = await promptKey(page)
  // One typo in a longer name is accepted (as "Hard"); a short or wrong name is not.
  const name = nameOf(first)
  const typed = name.length >= 6 ? name.slice(0, 2) + name[3] + name[2] + name.slice(4) : name
  await page.getByLabel("Your answer").fill(typed)
  await page.getByLabel("Your answer").press("Enter")
  await expect(feedback(page)).toHaveAttribute("data-correct", "true")
  await page.getByRole("button", { name: "Next" }).click()
  const second = await promptKey(page)
  await page.getByRole("button", { name: "I don't know" }).click()
  await expect(feedback(page)).toContainText(`The answer is ${nameOf(second)}.`)
  // New cards get suggestions from the pack while typing; picking one answers.
  await page.getByRole("button", { name: "Next" }).click()
  const third = await promptKey(page)
  const field = page.getByRole("combobox", { name: "Your answer" })
  await field.fill(nameOf(third).slice(0, 3))
  const options = page.getByRole("listbox", { name: "Suggestions" }).getByRole("option")
  await expect(options.first()).toBeVisible()
  await field.press("Escape")
  await expect(options.first()).toBeHidden()
  await expect(summary(page)).toBeHidden()
  await field.press("ArrowDown")
  await page.getByRole("option", { name: nameOf(third), exact: true }).click()
  await expect(feedback(page)).toHaveAttribute("data-correct", "true")
  await page.keyboard.press("Escape")
  await expect(summary(page)).toBeVisible()
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")

  await page.goto("/learn/flags-europe?answer=match")
  await expect(page.getByRole("heading", { name: "Match the pairs" })).toBeVisible()
  const flags = page.getByRole("group", { name: "Flags" }).locator("button")
  const count = await flags.count()
  expect(count).toBe(6)
  for (let i = 0; i < count; i++) {
    const flag = page.getByRole("group", { name: "Flags" }).locator('button[data-state="open"]').first()
    const key = (await flag.getAttribute("data-key"))!
    await flag.click()
    await page.getByRole("group", { name: "Names" }).locator(`button[data-key="${key}"]`).click()
  }
  await expect(feedback(page)).toContainText("6 of 6 right on the first try.")
  await page.keyboard.press("Escape")
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")

  const { cards } = await progress(page, ip)
  const asked = cards.filter((card) => card.exerciseId === "flag-to-name")
  expect(asked.length).toBe(9)
  expect(asked.find((card) => card.itemKey === second)).toMatchObject({ wrongCount: 1, reps: 1 })
})

test("uploads are checked, stored once, and older answers are replayed in order", async ({ page, ip, uid, request }) => {
  const anonymous = await request.post("/api/sessions", { data: sessionBody([{ itemKey: "ro", correct: true, at: Date.now() }]), headers: { "cf-connecting-ip": ip } })
  expect(anonymous.status()).toBe(401)

  await registerWithPasskey(page, uid())
  const now = Date.now()
  const later = sessionBody([
    { itemKey: "ro", correct: true, at: now - 60_000 },
    { itemKey: "md", correct: true, at: now - 50_000 },
  ])
  const first = await upload(page, ip, later)
  expect(first.status()).toBe(200)
  expect((await first.json()).status).toBe("saved")
  const again = await upload(page, ip, later)
  expect((await again.json()).status).toBe("duplicate")

  // A session from another device, answered earlier but uploaded later: Romania was wrong then.
  const earlier = sessionBody([{ itemKey: "ro", correct: false, at: now - 3_600_000 }])
  expect((await upload(page, ip, earlier)).status()).toBe(200)
  const { cards } = await progress(page, ip)
  const ro = cards.find((card) => card.itemKey === "ro")!
  expect(ro).toMatchObject({ reps: 2, wrongCount: 1, correctCount: 1, lastAnsweredAt: now - 60_000 })
  // Wrong first, right later: the last answer was right, so the card is not due right away.
  expect(ro.due).toBeGreaterThan(now)

  // Content and times are checked.
  const unknownItem = sessionBody([{ itemKey: "us", correct: true, at: now - 1_000 }])
  expect((await upload(page, ip, unknownItem)).status()).toBe(422)
  const future = sessionBody([{ itemKey: "ro", correct: true, at: now + 3_600_000 }])
  expect((await upload(page, ip, future)).status()).toBe(422)
  const easyChoice = { ...sessionBody([{ itemKey: "ro", correct: true, at: now - 1_000 }]) }
  easyChoice.answers[0].rating = 4
  expect((await upload(page, ip, easyChoice)).status()).toBe(422)
  expect((await upload(page, ip, { nonsense: true })).status()).toBe(400)
  const asForm = await page.request.post("/api/sessions", { data: JSON.stringify(later), headers: { "cf-connecting-ip": ip, "content-type": "text/plain" } })
  expect(asForm.status()).toBe(415)
})

test("practice takes new cards into learning but leaves cards that are not due alone", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  const now = Date.now()
  const practice = (answers: { itemKey: string; correct: boolean; at: number }[]) => upload(page, ip, sessionBody(answers, randomUUID(), "practice"))
  expect((await practice([{ itemKey: "ro", correct: true, at: now - 120_000 }, { itemKey: "md", correct: false, at: now - 110_000 }])).status()).toBe(200)
  let { cards } = await progress(page, ip)
  const ro = cards.find((card) => card.itemKey === "ro")!
  expect(ro).toMatchObject({ reps: 1, correctCount: 1 })
  expect(ro.state).not.toBe(0)
  expect(cards.find((card) => card.itemKey === "md")).toMatchObject({ reps: 1, wrongCount: 1 })

  // Practising Romania again a minute later counts the answer, not another review.
  expect((await practice([{ itemKey: "ro", correct: true, at: now - 60_000 }])).status()).toBe(200)
  ;({ cards } = await progress(page, ip))
  expect(cards.find((card) => card.itemKey === "ro")).toMatchObject({ reps: 1, correctCount: 2, due: ro.due })

  // The topic page no longer lists them as new.
  await page.goto("/topics/flags-europe")
  await expect(page.getByTestId("level-new")).toHaveText("44")
})

test("a learn session takes as many new cards as the learner picks", async ({ page, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/topics/flags-europe")
  await expect(page.getByTestId("pack-next")).toHaveText("Get to know 10 new")
  await page.getByTestId("pack-start").click()
  await expect(page.getByRole("radio", { name: /Learn.*Recommended/ })).toHaveAttribute("aria-checked", "true")
  await expect(page.getByTestId("start-learn")).toHaveText("Learn 10 new")
  await page.getByRole("button", { name: "Options" }).click()
  await page.getByTestId("new-cards-20").click()
  await expect(page.getByTestId("start-learn")).toHaveText("Learn 20 new")
  await page.getByTestId("start-learn").click()
  await expect(page).toHaveURL(/newCards=20/)
  await expect(page.getByTestId("session-count")).toHaveText("0 / 20")

  // The pick stays for the next visit; "all" takes the whole pack.
  await page.goto("/topics/flags-europe")
  await expect(page.getByTestId("pack-next")).toHaveText("Get to know 20 new")
  await page.getByTestId("pack-start").click()
  await page.getByRole("button", { name: "Options" }).click()
  await expect(page.getByTestId("new-cards-20")).toHaveAttribute("aria-checked", "true")
  await page.getByTestId("new-cards-all").click()
  await expect(page.getByTestId("start-learn")).toHaveText("Learn 46 new")
})

test("a guest who creates an account keeps every session, also in another tab", async ({ page, context, ip, uid }) => {
  await page.goto("/learn/flags-europe?answer=multiple-choice")
  await playChoices(page)
  await expect(page.getByTestId("guest-save")).toBeVisible()
  // Another tab (sessionStorage is per tab, localStorage is not) still knows the first session:
  // the next one asks ten other cards.
  const tab = await context.newPage()
  await tab.goto("/learn/flags-europe?answer=multiple-choice")
  expect(await playChoices(tab)).toHaveLength(10)
  await expect(tab.getByTestId("guest-save")).toBeVisible()
  await registerWithPassword(tab, uid())
  await expect
    .poll(async () => (await progress(tab, ip)).cards.length, { message: "the guest's answers arrive" })
    .toBe(20)
  // A new account takes them without asking.
  await expect(tab.getByTestId("guest-adopt")).toHaveCount(0)
})

test("signing in to an existing account asks before taking over guest answers", async ({ page, ip, uid }) => {
  const account = await registerWithPassword(page, uid())
  await signOut(page)
  await page.goto("/learn/flags-europe?answer=multiple-choice")
  await playChoices(page)
  await expect(page.getByTestId("guest-save")).toBeVisible()
  await signInWithPassword(page, account.email, account.password!)
  await expect(page.getByTestId("guest-adopt")).toContainText("10 answers")
  await page.getByRole("button", { name: "Discard" }).click()
  await expect(page.getByTestId("guest-adopt")).toHaveCount(0)
  expect((await progress(page, ip)).cards).toHaveLength(0)

  // Declined answers are gone; new ones are offered again and arrive once accepted.
  await signOut(page)
  await page.goto("/learn/flags-europe?answer=multiple-choice")
  await playChoices(page)
  await signInWithPassword(page, account.email, account.password!)
  await page.getByRole("button", { name: "Add to my account" }).click()
  await expect
    .poll(async () => (await progress(page, ip)).cards.length, { message: "the guest's answers arrive" })
    .toBe(10)
  await page.reload()
  await expect(page.getByTestId("guest-adopt")).toHaveCount(0)
})

test("an account stores at most 20,000 answers a day", async ({ page, ip, uid }) => {
  const account = await registerWithPasskey(page, uid())
  const now = Date.now()
  countDailyAnswers(account.email, 19_999)
  expect((await upload(page, ip, sessionBody([{ itemKey: "ro", correct: true, at: now - 2_000 }]))).status()).toBe(200)
  const over = await upload(page, ip, sessionBody([{ itemKey: "ro", correct: true, at: now - 1_000 }]))
  expect(over.status()).toBe(429)
  expect((await over.json()).code).toBe("DAILY_ANSWER_LIMIT")
  expect(Number(over.headers()["retry-after"])).toBeGreaterThan(0)
})
