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
