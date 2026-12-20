import { randomUUID } from "node:crypto"
import { expect, registerWithPasskey, test } from "./fixtures"

// The topics page on wide screens and the sidebar: the sidebar lists the pinned packs (or, with
// none pinned, the three learned last) and under them the topic areas, folded until opened; the
// pin sits in the topics table. The global search sits under the logo (⌘K / Ctrl+K). Pins are stored per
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

})

test("the sidebar lists the topic areas under the pins, folded until opened", async ({ page }) => {
  await page.goto("/dashboard")
  const sidebar = page.locator("[data-sidebar='sidebar']")
  const fold = sidebar.getByTestId("nav-fold-geography")
  await expect(fold).toHaveAttribute("aria-expanded", "false")
  await expect(sidebar.getByTestId("nav-kind-geography-flags")).toHaveCount(0)

  // Folded out, the kinds lead to the area's overview of that kind; the choice survives a reload.
  await fold.click()
  await expect(fold).toHaveAttribute("aria-expanded", "true")
  await sidebar.getByTestId("nav-kind-geography-flags").click()
  await expect(page).toHaveURL(/\/collections\/geography\?kind=flags$/)
  await expect(sidebar.getByTestId("nav-kind-geography-flags")).toHaveAttribute("aria-current", "page")
  await page.reload()
  await expect(sidebar.getByTestId("nav-fold-geography")).toHaveAttribute("aria-expanded", "true")
  await expect(sidebar.getByTestId("nav-fold-space")).toHaveAttribute("aria-expanded", "false")

  // The area itself opens its overview.
  await sidebar.getByTestId("nav-collection-space").click()
  await expect(page).toHaveURL(/\/collections\/space$/)
})

test("long pinned titles are cut off instead of making the sidebar scroll sideways", async ({ page }) => {
  await page.goto("/dashboard")
  await page.evaluate(() => localStorage.setItem("skylearn.pins.guest", JSON.stringify(["greek-major-gods", "cities-germany-top-20"])))
  await page.reload()
  const sidebar = page.locator("[data-sidebar='sidebar']")
  await expect(sidebar.getByTestId("nav-pin-cities-germany-top-20")).toBeVisible()
  const viewport = sidebar.locator("[data-slot='scroll-area-viewport']")
  const size = await viewport.evaluate((el) => ({
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    scrollbar: getComputedStyle(el).scrollbarWidth,
  }))
  expect(size.scrollWidth).toBe(size.clientWidth)
  // The native bar stays hidden; the area draws its own.
  expect(size.scrollbar).toBe("none")
})

test("the search under the logo finds topics, areas and pages", async ({ page }) => {
  await page.goto("/dashboard")
  const sidebar = page.locator("[data-sidebar='sidebar']")
  await sidebar.getByTestId("nav-search").click()
  const dialog = page.getByTestId("search-dialog")
  const input = dialog.getByTestId("search-input")
  await expect(input).toBeFocused()
  // Without a query it lists the areas and pages.
  await expect(dialog.getByTestId("search-result-area-geography")).toBeVisible()
  await expect(dialog.getByTestId("search-result-page-stats")).toBeVisible()

  // A query ranks titles that start with it first; Enter opens the highlighted entry.
  await input.fill("flags of eur")
  await expect(dialog.getByRole("option").first()).toHaveAttribute("data-testid", "search-result-pack-flags-europe")
  await expect(dialog.getByRole("option").first()).toHaveAttribute("aria-selected", "true")
  await input.press("Enter")
  await expect(page).toHaveURL(/\/topics\/flags-europe$/)
  await expect(dialog).toHaveCount(0)

  // Ctrl+K opens it anywhere; the arrow keys move, an area opens its overview.
  await page.keyboard.press("Control+k")
  await expect(input).toBeFocused()
  await input.fill("mytho")
  await expect(dialog.getByTestId("search-result-area-mythology")).toBeVisible()
  await expect(dialog.getByTestId("search-result-pack-greek-major-gods")).toBeVisible()
  await dialog.getByTestId("search-result-area-mythology").click()
  await expect(page).toHaveURL(/\/collections\/mythology$/)

  // Nothing found, and Escape closes it.
  await page.keyboard.press("Control+k")
  await input.fill("zzzz")
  await expect(dialog.getByTestId("search-empty")).toBeVisible()
  await input.press("Escape")
  await expect(dialog).toHaveCount(0)
})

test("the search ignores accents and finds German titles", async ({ page }) => {
  await page.goto("/de/dashboard")
  await expect(page.getByTestId("nav-search")).toContainText("Suchen")
  await page.keyboard.press("Control+k")
  const dialog = page.getByTestId("search-dialog")
  await dialog.getByTestId("search-input").fill("lander europas")
  await expect(dialog.getByRole("option").first()).toHaveAttribute("data-testid", "search-result-pack-countries-europe")
  // The English title finds it too.
  await dialog.getByTestId("search-input").fill("flags")
  await expect(dialog.getByTestId("search-result-pack-flags-europe")).toBeVisible()
  await dialog.getByTestId("search-input").press("ArrowDown")
  await expect(dialog.getByRole("option").nth(1)).toHaveAttribute("aria-selected", "true")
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

test("the continue row shows scroll arrows only where more packs follow", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  for (const [packId, keys] of [
    ["flags-europe", ["ch", "de"]],
    ["flags-africa", ["ng", "ke"]],
    ["flags-asia", ["jp", "cn"]],
    ["flags-north-america", ["us", "ca"]],
    ["flags-south-america", ["br", "ar"]],
    ["flags-oceania", ["au", "nz"]],
  ] as const) {
    const upload = await page.request.post("/api/sessions", {
      data: session(packId, "flag-to-name", [...keys]),
      headers: { "cf-connecting-ip": ip, "content-type": "application/json" },
    })
    expect(upload.status()).toBe(200)
  }
  await page.goto("/topics")
  await expect(page.getByTestId("continue-flags-oceania")).toBeVisible()
  const back = page.getByTestId("scroll-row-start")
  const forward = page.getByTestId("scroll-row-end")
  await expect(back).toHaveCSS("opacity", "0")
  await expect(forward).toHaveCSS("opacity", "1")

  // Seven cards (the world pack counts as started too): one step reaches the end.
  await forward.click()
  await expect(back).toHaveCSS("opacity", "1")
  await expect(forward).toHaveCSS("opacity", "0")
  await back.click()
  await expect(back).toHaveCSS("opacity", "0")
  await expect(forward).toHaveCSS("opacity", "1")
})
