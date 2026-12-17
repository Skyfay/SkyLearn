import { expect, makeAdmin, registerWithPasskey, test } from "./fixtures"

// The instance's legal pages: admins write them in the admin area, everyone reads them at /privacy
// and finds the link at sign-in. Only admins may save.

test.use({ viewport: { width: 1440, height: 900 } })

test("an admin writes the imprint, guests find it at sign-in", async ({ page, uid, ip }) => {
  const id = uid()
  const account = await registerWithPasskey(page, id)
  makeAdmin(account.email)
  await page.goto("/admin/legal")
  const editor = page.getByTestId("admin-legal")
  await editor.getByRole("button", { name: "Imprint" }).click()
  await editor.getByRole("button", { name: "English" }).click()
  const text = `# Imprint\n\nRun by **Operator ${id}**.\n\n- [Mail](mailto:test@example.com)\n\n<script>alert(1)</script>`
  await editor.getByRole("textbox").fill(text)
  await editor.getByRole("button", { name: "Preview" }).click()
  await expect(editor.getByRole("heading", { name: "Imprint" })).toBeVisible()
  await editor.getByRole("button", { name: "Save" }).click()
  await expect(editor.getByRole("status")).toHaveText("Saved.")

  const guest = await page.context().browser()!.newContext()
  const visitor = await guest.newPage()
  await visitor.goto(`${new URL(page.url()).origin}/login`)
  await visitor.getByTestId("instance-links").getByRole("link", { name: "Imprint" }).click()
  await expect(visitor).toHaveURL(/\/imprint$/)
  const article = visitor.getByTestId("legal-page")
  await expect(article.getByText(`Operator ${id}`)).toBeVisible()
  await expect(article.locator("script")).toHaveCount(0)
  // German readers get the English text with a note until a German one exists.
  await visitor.goto(`${new URL(page.url()).origin}/de/imprint`)
  await expect(visitor.getByText("Diese Seite gibt es noch nicht in deiner Sprache.")).toBeVisible()

  const refused = await visitor.request.post("/api/admin/legal/imprint/en", { data: { body: "x" }, headers: { "cf-connecting-ip": ip } })
  expect(refused.status()).toBe(401)
  await guest.close()

  // Removing the text removes the page and its link.
  await editor.getByRole("button", { name: "Edit" }).click()
  await editor.getByRole("textbox").fill("")
  await editor.getByRole("button", { name: "Save" }).click()
  await expect(editor.getByRole("status")).toHaveText("Saved.")
  expect((await page.request.get("/api/legal/imprint?locale=en", { headers: { "cf-connecting-ip": ip } })).status()).toBe(404)
})

test("a page can link elsewhere or have one text for every language", async ({ page, uid, ip }) => {
  const id = uid()
  const account = await registerWithPasskey(page, id)
  makeAdmin(account.email)
  const headers = { "cf-connecting-ip": ip }
  await page.goto("/admin/legal")
  const editor = page.getByTestId("admin-legal")
  await editor.getByRole("button", { name: "Privacy policy" }).click()

  // One text for all languages: German readers get it without the "other language" note.
  await editor.getByTestId("legal-locale-all").click()
  await editor.getByRole("textbox").fill(`# Privacy\n\nOne text ${id}.`)
  await editor.getByRole("button", { name: "Save" }).click()
  await expect(editor.getByRole("status")).toHaveText("Saved.")
  await page.goto("/de/privacy")
  await expect(page.getByTestId("legal-page").getByText(`One text ${id}.`)).toBeVisible()
  await expect(page.getByText("Diese Seite gibt es noch nicht in deiner Sprache.")).toHaveCount(0)

  // A link replaces the text; only absolute http(s) addresses are taken.
  await page.goto("/admin/legal")
  await editor.getByRole("button", { name: "Privacy policy" }).click()
  await editor.getByTestId("legal-mode-link").click()
  expect((await page.request.post("/api/admin/legal/privacy/link", { data: { url: "javascript:alert(1)" }, headers })).status()).toBe(400)
  await editor.getByTestId("legal-link-url").fill(`https://example.com/privacy-${id}`)
  await editor.getByRole("button", { name: "Save" }).click()
  await expect(editor.getByRole("status")).toHaveText("Saved.")
  const links = await (await page.request.get("/api/legal", { headers })).json()
  expect(links.privacy.url).toBe(`https://example.com/privacy-${id}`)
  const guest = await page.context().browser()!.newContext()
  const visitor = await guest.newPage()
  await visitor.goto(`${new URL(page.url()).origin}/login`)
  await expect(visitor.getByTestId("instance-links").getByRole("link", { name: "Privacy policy" })).toHaveAttribute("href", `https://example.com/privacy-${id}`)
  await guest.close()

  // Removing the link shows the text again; removing the text hides the page.
  await page.goto("/admin/legal")
  await editor.getByRole("button", { name: "Privacy policy" }).click()
  await editor.getByRole("button", { name: "Remove link" }).click()
  await expect(editor.getByRole("status")).toContainText("Link removed.")
  expect((await (await page.request.get("/api/legal", { headers })).json()).privacy).toEqual({ url: null, locales: ["*"] })
  await editor.getByTestId("legal-mode-text").click()
  await editor.getByRole("textbox").fill("")
  await editor.getByRole("button", { name: "Save" }).click()
  await expect(editor.getByRole("status")).toHaveText("Saved.")
  expect((await (await page.request.get("/api/legal", { headers })).json()).privacy).toEqual({ url: null, locales: [] })
})
