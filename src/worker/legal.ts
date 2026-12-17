import { Hono } from "hono"
import { isLegalKind, type LegalLinks } from "@shared/legal"
import type { AppEnv } from "./app"
import { findLegalPage, legalLocales } from "./db/legal"
import { instanceFromEnv } from "./html"

// The instance's legal pages, public (no sign-in): links on the start page, sign-in and the account
// menu. Admins edit them under /api/admin/legal.
//
//   GET /api/legal                  where each page is: { privacy: { url, locales }, imprint: … }
//   GET /api/legal/:kind?locale=de  one page in the closest language

export const legal = new Hono<AppEnv>()

legal.get("/", async (c) => {
  const instance = instanceFromEnv(c.env)
  const locales = await legalLocales(c.var.prisma)
  const links: LegalLinks = {
    privacy: { url: instance.privacyUrl, locales: locales.privacy },
    imprint: { url: instance.imprintUrl, locales: locales.imprint },
  }
  return c.json(links, 200, { "Cache-Control": "public, max-age=60" })
})

legal.get("/:kind", async (c) => {
  const kind = c.req.param("kind")
  if (!isLegalKind(kind)) return c.json({ code: "NOT_FOUND" }, 404)
  const page = await findLegalPage(c.var.prisma, kind, (c.req.query("locale") ?? "en").slice(0, 10))
  if (!page) return c.json({ code: "NOT_FOUND" }, 404)
  return c.json(page, 200, { "Cache-Control": "public, max-age=60" })
})
