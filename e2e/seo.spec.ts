import { expect, test } from "./fixtures"

// What crawlers see before the SPA runs: robots.txt, the sitemap, the head of public pages,
// noindex on account pages and 404 for unknown ones. Works the same on the Worker and on Node.

test("robots.txt points to a sitemap of the public pages in both languages", async ({ request, baseURL }) => {
  const robots = await request.get("/robots.txt")
  expect(robots.headers()["content-type"]).toContain("text/plain")
  expect(await robots.text()).toContain(`Sitemap: ${baseURL}/sitemap.xml`)

  const sitemap = await request.get("/sitemap.xml")
  expect(sitemap.headers()["content-type"]).toContain("application/xml")
  const xml = await sitemap.text()
  for (const path of ["/", "/de/", "/topics", "/de/topics", "/topics/flags-europe", "/de/collections/geography"]) {
    expect(xml, path).toContain(`<loc>${baseURL}${path}</loc>`)
  }
  expect(xml).not.toContain("/dashboard")
  expect(xml).not.toContain("/login")
})

test("a topic page carries its own title, language versions and preview", async ({ request, baseURL }) => {
  const response = await request.get("/de/topics/flags-europe?exercise=flag-to-name")
  expect(response.status()).toBe(200)
  expect(response.headers()["x-robots-tag"]).toBeUndefined()
  const html = await response.text()
  expect(html).toMatch(/<html[^>]* lang="de"/)
  expect(html).toContain("<title>Flaggen Europas · SkyLearn</title>")
  expect(html).toContain(`<link rel="canonical" href="${baseURL}/de/topics/flags-europe">`)
  expect(html).toContain(`<link rel="alternate" hreflang="en" href="${baseURL}/topics/flags-europe">`)
  expect(html).toContain('<meta property="og:title" content="Flaggen Europas · SkyLearn">')
  expect(html).toContain('"@type":"BreadcrumbList"')
  expect((await request.get("/og.png")).headers()["content-type"]).toBe("image/png")
})

test("account pages are noindex and unknown pages answer 404", async ({ page, request }) => {
  const dashboard = await request.get("/dashboard")
  expect(dashboard.headers()["x-robots-tag"]).toBe("noindex")
  expect(await dashboard.text()).toContain('<meta name="robots" content="noindex">')

  expect((await request.get("/topics/no-such-topic")).status()).toBe(404)
  const missing = await page.goto("/no-such-page")
  expect(missing?.status()).toBe(404)
  await expect(page.getByRole("heading", { name: "We could not find this page." })).toBeVisible()
  await expect(page.getByTestId("not-found-path")).toHaveText("404 · /no-such-page")
  await expect(page).toHaveTitle("Page not found · SkyLearn")

  // An unknown topic shows the same page inside the app.
  await page.goto("/topics/no-such-topic")
  await expect(page.getByTestId("not-found")).toBeVisible()
})
