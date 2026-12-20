import { expect, registerWithPassword, rewindSeenPacks, signInWithPassword, test } from "./fixtures"

// "What's new": after an update a signed-in learner is shown the packs that came out or grew since
// they last closed the notice. A new account starts with nothing to show; what was closed stays
// closed on every device.

test("shows new and grown packs once per account", async ({ page, uid, newDevice }) => {
  const account = await registerWithPassword(page, uid())
  await page.goto("/dashboard")
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  // The first check records the content the account starts with: no notice for a new account.
  await expect.poll(async () => (await (await page.request.get("/api/whats-new")).json()).packs).toEqual([])
  await expect(page.getByTestId("whats-new")).toHaveCount(0)

  // An update brings the times tables up to 20 × 20 and grows the European flags by three.
  rewindSeenPacks(account.email, { forget: ["times-tables-large"], shrink: { "flags-europe": 3 } })
  await page.reload()
  const notice = page.getByTestId("whats-new")
  await expect(notice).toBeVisible()
  await expect(notice.getByTestId("whats-new-times-tables-large")).toContainText("New")
  await expect(notice.getByTestId("whats-new-flags-europe")).toContainText("+3 entries")
  await expect(notice.locator("a")).toHaveCount(2)

  // Another device of the same account still has it until it is closed somewhere.
  const other = await newDevice()
  await signInWithPassword(other, account.email, account.password!)
  await expect(other.getByTestId("whats-new")).toBeVisible()

  await notice.getByRole("button", { name: "Got it" }).click()
  await expect(notice).toHaveCount(0)
  await expect.poll(async () => (await (await page.request.get("/api/whats-new")).json()).packs).toEqual([])
  await page.reload()
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(page.getByTestId("whats-new")).toHaveCount(0)
  await other.reload()
  await expect(other.getByRole("heading", { level: 1 })).toBeVisible()
  await expect(other.getByTestId("whats-new")).toHaveCount(0)
})

test("opening a listed pack also closes the notice", async ({ page, uid }) => {
  const account = await registerWithPassword(page, uid())
  await page.goto("/dashboard")
  await expect.poll(async () => (await (await page.request.get("/api/whats-new")).json()).packs).toEqual([])
  rewindSeenPacks(account.email, { forget: ["planets-order"] })
  await page.reload()
  await page.getByTestId("whats-new-planets-order").click()
  await expect(page).toHaveURL(/\/topics\/planets-order/)
  await expect(page.getByTestId("whats-new")).toHaveCount(0)
  await expect.poll(async () => (await (await page.request.get("/api/whats-new")).json()).packs).toEqual([])
})

test("refuses guests and ignores unknown packs", async ({ page, uid }) => {
  expect((await page.request.get("/api/whats-new")).status()).toBe(401)
  await registerWithPassword(page, uid())
  const seen = await page.request.post("/api/whats-new/seen", { data: { packs: ["flags-europe", "no-such-pack"] } })
  expect(seen.status()).toBe(200)
  expect((await seen.json()).packs).toEqual(["flags-europe"])
  expect((await page.request.post("/api/whats-new/seen", { data: { packs: "flags-europe" } })).status()).toBe(400)
})
