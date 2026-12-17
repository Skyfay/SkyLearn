import { randomUUID } from "node:crypto"
import { expect, registerWithPasskey, test } from "./fixtures"

// The topics page on wide screens and the sidebar: the sidebar lists only pinned packs (or, with
// none pinned, the three learned last), the pin sits in the topics table. Pins are stored per
// account, for guests in the browser, and move to the account on registration.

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

test("a guest finds topics on their own page and pins them to the sidebar", async ({ page }) => {
  await page.goto("/dashboard")
  const sidebar = page.locator("[data-sidebar='sidebar']")
  await expect(sidebar.getByTestId("nav-pinned-empty")).toBeVisible()
  await sidebar.getByRole("link", { name: "Topics", exact: true }).click()
  await expect(page).toHaveURL(/\/topics$/)
  await expect(page.getByRole("heading", { name: "Topics", level: 1 })).toBeVisible()
  await expect(page.getByTestId("collection-tile-geography")).toBeVisible()

  // A collection's chip shows its packs as a table with a pin per row.
  await page.getByTestId("topics-filter-geography").click()
  await expect(page).toHaveURL(/\/topics\?filter=geography$/)
  const row = page.getByTestId("pack-row-flags-europe")
  await expect(row).toContainText("Geography")
  await expect(row).toContainText("not yet")
  const pin = page.getByTestId("pin-flags-europe")
  await expect(pin).toHaveAttribute("aria-pressed", "false")
  await pin.click()
  await expect(pin).toHaveAttribute("aria-pressed", "true")
  await expect(sidebar.getByTestId("nav-pin-flags-europe")).toBeVisible()
  await expect(sidebar.getByTestId("nav-pinned-empty")).toHaveCount(0)

  // The pin stays after a reload, and the "Pinned" chip lists it.
  await page.reload()
  await expect(sidebar.getByTestId("nav-pin-flags-europe")).toBeVisible()
  await page.getByTestId("topics-filter-pinned").click()
  await expect(page.locator("[data-testid^='pack-row-']")).toHaveCount(1)

  // The sidebar entry opens the pack; unpinning empties the sidebar again.
  await sidebar.getByTestId("nav-pin-flags-europe").click()
  await expect(page).toHaveURL(/\/topics\/flags-europe$/)

  // The pack's own page pins and unpins it too, without the search.
  const headerPin = page.getByTestId("pack-pin")
  await expect(headerPin).toHaveAttribute("aria-pressed", "true")
  await headerPin.click()
  await expect(headerPin).toHaveAttribute("aria-pressed", "false")
  await expect(sidebar.getByTestId("nav-pinned-empty")).toBeVisible()
  await headerPin.click()
  await expect(headerPin).toHaveAttribute("aria-pressed", "true")
  await expect(sidebar.getByTestId("nav-pin-flags-europe")).toBeVisible()

  await page.goto("/topics?filter=pinned")
  await page.getByTestId("pin-flags-europe").click()
  await expect(page.getByText("Nothing pinned yet. The pin in the list or at the top of a topic puts it into the sidebar.")).toBeVisible()
  await expect(sidebar.getByTestId("nav-pinned-empty")).toBeVisible()

  // "All topics" under the list leads back to the page.
  await page.goto("/dashboard")
  await sidebar.getByTestId("nav-all-topics").click()
  await expect(page).toHaveURL(/\/topics$/)
})

test("an account shows its last learned packs until it pins one, and keeps a guest's pins", async ({ page, ip, uid }) => {
  // Pinned as a guest, then registered: the pin moves to the account.
  await page.goto("/topics?filter=geography")
  await page.getByTestId("pin-capitals-europe").click()
  await registerWithPasskey(page, uid())
  await page.goto("/topics?filter=pinned")
  await expect(page.getByTestId("pack-row-capitals-europe")).toBeVisible()
  const pins = await page.request.get("/api/pins")
  expect(await pins.json()).toEqual({ pins: ["capitals-europe"] })

  // Unpinned, the sidebar falls back to the packs learned last, newest first.
  await page.getByTestId("pin-capitals-europe").click()
  await expect.poll(async () => (await (await page.request.get("/api/pins")).json()).pins).toEqual([])
  for (const [packId, keys] of [
    ["flags-europe", ["ch", "de"]],
    ["flags-africa", ["ng", "ke"]],
  ] as const) {
    const upload = await page.request.post("/api/sessions", {
      data: session(packId, "flag-to-name", [...keys]),
      headers: { "cf-connecting-ip": ip, "content-type": "application/json" },
    })
    expect(upload.status()).toBe(200)
  }
  await page.goto("/topics")
  const sidebar = page.locator("[data-sidebar='sidebar']")
  await expect(sidebar.getByText("Recently learned")).toBeVisible()
  await expect(sidebar.locator("[data-testid^='nav-pin-']")).toHaveCount(2)
  await expect(sidebar.locator("[data-testid^='nav-pin-']").first()).toHaveAttribute("data-testid", "nav-pin-flags-africa")
  // Continue lists the same packs, last learned first.
  await expect(page.locator("[data-testid^='continue-']").first()).toHaveAttribute("data-testid", "continue-flags-africa")

  // Once a pack is pinned, only pinned packs are listed, on every device of the account.
  await page.goto("/topics?filter=started")
  await expect(page.getByTestId("pack-row-flags-europe")).toContainText("today")
  await page.getByTestId("pin-flags-europe").click()
  await expect(sidebar.getByText("Pinned", { exact: true })).toBeVisible()
  await expect(sidebar.locator("[data-testid^='nav-pin-']")).toHaveCount(1)
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await expect(sidebar.getByTestId("nav-pin-flags-europe")).toBeVisible()
  await expect(sidebar.locator("[data-testid^='nav-pin-']")).toHaveCount(1)
})
