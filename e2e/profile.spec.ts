import type { Page } from "@playwright/test"
import { expect, giveDiamond, registerWithPasskey, test } from "./fixtures"

// The public profile at /user/<username>: private until switched on, the same 404 for a private
// and an unknown name (page and API), only the sections switched on, never private data, noindex
// and no sitemap entry until search engines are allowed, the link preview image, and the share
// hint after the first diamond.

test.use({ viewport: { width: 1440, height: 900 } })

/** Plays a multiple-choice session of "Flags of Europe" to the end, every answer right. */
async function learnFlags(page: Page): Promise<void> {
  await page.goto("/learn/flags-europe?answer=multiple-choice")
  for (let step = 0; step < 120; step++) {
    if (await page.getByTestId("summary").isVisible()) break
    if (await page.getByTestId("feedback").isVisible()) {
      await page.getByRole("button", { name: "Next" }).click()
      continue
    }
    const src = await page.locator("section img").first().getAttribute("src")
    const key = /\/flags\/([a-z0-9-]+)\./.exec(src ?? "")![1]
    await page.locator(`button[data-key="${key}"][data-state="open"]`).click()
    await expect(page.locator(`button[data-key="${key}"][data-state="open"]`)).toHaveCount(0)
  }
  await expect(page.getByTestId("save-status")).toHaveAttribute("data-status", "done")
}

const toggle = (page: Page, id: string) => page.getByTestId(id)
/** Flips a switch and waits until the server stored it: the page shows the new state before that. */
async function flip(page: Page, id: string) {
  const saved = page.waitForResponse((r) => new URL(r.url()).pathname === "/api/profile" && r.request().method() !== "GET")
  await toggle(page, id).click()
  expect((await saved).ok()).toBe(true)
}

test("a profile is private until switched on and then shows only what its owner allows", async ({ page, uid, browser, request, baseURL }) => {
  const account = await registerWithPasskey(page, uid())
  const name = account.username
  await learnFlags(page)

  // Private by default: the page and the API answer exactly like a name nobody has.
  const privatePage = await request.get(`/user/${name}`)
  const unknownPage = await request.get(`/user/nobody_${uid()}`)
  expect(privatePage.status()).toBe(404)
  expect(unknownPage.status()).toBe(404)
  expect(privatePage.headers()["x-robots-tag"]).toBe("noindex")
  const privateApi = await request.get(`/api/users/${name}`)
  const unknownApi = await request.get(`/api/users/nobody_${uid()}`)
  expect(privateApi.status()).toBe(404)
  expect(await privateApi.text()).toBe(await unknownApi.text())
  expect((await request.get(`/api/users/${name}/og.png`)).status()).toBe(404)

  await page.goto("/settings?section=profile")
  await expect(page.getByTestId("profile-state")).toHaveText("Private")
  await expect(page.getByTestId("profile-link-name")).toHaveText(name)
  await expect(toggle(page, "profile-section-gems")).toBeDisabled()
  await flip(page, "profile-enabled")
  await expect(page.getByTestId("profile-state")).toHaveText("Public")
  await expect(toggle(page, "profile-section-gems")).toBeEnabled()

  // A visitor without an account.
  const visitor = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  await visitor.goto(`${baseURL}/user/${name.toUpperCase()}`)
  await expect(visitor.getByTestId("profile-name")).toHaveText(name)
  await expect(visitor.getByTestId("profile-value-streak")).toHaveText("1 day")
  await expect(visitor.getByTestId("profile-value-days")).toHaveText("1")
  await expect(visitor.getByTestId("profile-calendar").locator('[data-shade="4"]')).toHaveCount(1)
  await expect(visitor.getByTestId("profile-topic-flags-europe")).toContainText("Flags of Europe")
  await expect(visitor.getByTestId("profile-gems")).toContainText("No gems yet")
  await expect(visitor.getByTestId("profile-invite")).toBeVisible()
  await expect(visitor.getByTestId("profile-own-note")).toHaveCount(0)

  // The map of a map topic, in tones of the accent.
  await visitor.getByTestId("profile-map-flags-europe").click()
  const map = visitor.getByTestId("profile-map")
  await expect(map.getByTestId("progress-map")).toBeVisible()
  await expect(map.locator('[data-key="ch"]')).toHaveAttribute("data-level", /^(new|learning|consolidated|mastered)$/)
  await expect(map.locator("path[data-level]").first()).toHaveClass(/fill-(primary|map-land)/)
  await visitor.keyboard.press("Escape")

  // Nothing private in what visitors get.
  const api = await request.get(`/api/users/${name}`)
  expect(api.status()).toBe(200)
  const json = await api.text()
  for (const secret of [account.email, "admin", "role", "due", "answer", "mistake", "confusion", "passkey", "email"]) expect(json, secret).not.toContain(secret)
  expect(Object.keys(JSON.parse(json)).sort()).toEqual(["calendar", "gems", "known", "since", "streak", "topics", "username"])

  // Not indexed until allowed: noindex, no sitemap entry; the link preview is the profile's own image.
  let head = await request.get(`/user/${name}`)
  expect(head.status()).toBe(200)
  expect(head.headers()["x-robots-tag"]).toBe("noindex")
  let html = await head.text()
  expect(html).toContain(`<title>${name} · SkyLearn</title>`)
  const image = /<meta property="og:image" content="([^"]+)"/.exec(html)![1].replaceAll("&#38;", "&")
  expect(image).toContain(`/api/users/${name}/og.png?lang=en&v=`)
  const png = await request.get(image)
  expect(png.headers()["content-type"]).toBe("image/png")
  expect((await png.body()).subarray(1, 4).toString()).toBe("PNG")
  expect(await (await request.get("/sitemap.xml")).text()).not.toContain(`/user/${name}`)

  await flip(page, "profile-indexable")
  await expect(toggle(page, "profile-indexable")).toBeChecked()
  head = await request.get(`/de/user/${name}`)
  expect(head.headers()["x-robots-tag"]).toBeUndefined()
  html = await head.text()
  expect(html).toContain(`<link rel="canonical" href="${baseURL}/de/user/${name}">`)
  expect(html).toContain('<meta property="og:type" content="profile">')
  expect(await (await request.get("/sitemap.xml")).text()).toContain(`<loc>${baseURL}/user/${name}</loc>`)

  // Sections switched off disappear; the map needs the topics.
  await flip(page, "profile-section-gems")
  await flip(page, "profile-section-calendar")
  await flip(page, "profile-section-topics")
  await expect(toggle(page, "profile-section-map")).toBeDisabled()
  await visitor.reload()
  await expect(visitor.getByTestId("profile-name")).toHaveText(name)
  await expect(visitor.getByTestId("profile-gems")).toHaveCount(0)
  await expect(visitor.getByTestId("profile-calendar")).toHaveCount(0)
  await expect(visitor.getByTestId("profile-topics")).toHaveCount(0)
  await expect(visitor.getByTestId("profile-value-streak")).toBeVisible()
  expect(Object.keys(await (await request.get(`/api/users/${name}`)).json()).sort()).toEqual(["since", "streak", "username"])

  // The owner sees a note to edit it.
  await page.goto(`/user/${name}`)
  await expect(page.getByTestId("profile-own-note")).toBeVisible()

  // Switched off again: gone, also from the sitemap.
  await page.goto("/settings?section=profile")
  await flip(page, "profile-enabled")
  await expect(page.getByTestId("profile-state")).toHaveText("Private")
  expect((await request.get(`/user/${name}`)).status()).toBe(404)
  expect(await (await request.get("/sitemap.xml")).text()).not.toContain(`/user/${name}`)
  await visitor.reload()
  await expect(visitor.getByTestId("profile-missing")).toBeVisible()
  await visitor.close()
})

test("the first diamond offers to share the profile until declined", async ({ page, uid }) => {
  const account = await registerWithPasskey(page, uid())
  await page.goto("/dashboard")
  await expect(page.getByRole("heading", { name: /Hello/ })).toBeVisible()
  await expect(page.getByTestId("share-hint")).toHaveCount(0)

  // The first diamond: offered; "Later" waits for the next one.
  giveDiamond(account.email, new Date(Date.now() - 60_000))
  await page.reload()
  await expect(page.getByTestId("share-hint")).toContainText("Your first diamond. Share your profile?")
  await page.getByTestId("share-hint").getByRole("button", { name: "Later" }).click()
  await expect(page.getByTestId("share-hint")).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole("heading", { name: /Hello/ })).toBeVisible()
  await expect(page.getByTestId("share-hint")).toHaveCount(0)

  // The next diamond asks again; "Set up" leads to the settings, "Don't ask again" ends it.
  giveDiamond(account.email, new Date(Date.now() + 60_000), "name-to-flag")
  await page.reload()
  await expect(page.getByTestId("share-hint")).toContainText("Another diamond")
  await page.getByTestId("share-hint").getByText("Set up").click()
  await expect(page).toHaveURL(/section=profile/)
  await expect(page.getByTestId("profile-state")).toHaveText("Private")
  await page.goto("/dashboard")
  await page.getByTestId("share-hint").getByRole("button", { name: "Don't ask again" }).click()
  await expect(page.getByTestId("share-hint")).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole("heading", { name: /Hello/ })).toBeVisible()
  await expect(page.getByTestId("share-hint")).toHaveCount(0)

  // A public profile is shared from the settings: preview, link and visible sections.
  await page.goto("/settings?section=profile")
  await page.getByTestId("profile-enabled").click()
  await page.getByTestId("profile-share-open").click()
  const dialog = page.getByTestId("share-dialog")
  await expect(dialog.getByTestId("share-url")).toHaveValue(new RegExp(`/user/${account.username}$`))
  await expect(dialog.getByTestId("share-preview")).toContainText(account.username)
  await expect(dialog).toContainText("5 of 5 sections visible")
})
