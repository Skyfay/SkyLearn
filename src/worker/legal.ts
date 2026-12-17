import { Hono } from "hono"
import { isLegalKind, type LegalKind, type LegalLinks } from "@shared/legal"
import type { AppEnv } from "./app"
import { findLegalPage, legalLinks, legalLocales } from "./db/legal"
import { instanceFromEnv } from "./html"

// The instance's legal pages, public (no sign-in): links on the start page, sign-in and the account
// menu. Admins edit them under /api/admin/legal.
//
//   GET /api/legal                  where each page is: { privacy: { url, locales }, imprint: … }
//   GET /api/legal/:kind?locale=de  one page in the closest language (its own, the text for all, English)

export const legal = new Hono<AppEnv>()

legal.get("/", async (c) => {
  const instance = instanceFromEnv(c.env)
  const [locales, adminLinks] = await Promise.all([legalLocales(c.var.prisma), legalLinks(c.var.prisma)])
  // The Worker's vars go first, then a link admins set, then the page's own text (locales).
  const adminUrl = (kind: LegalKind) => adminLinks.find((link) => link.kind === kind)?.url ?? null
  const links: LegalLinks = {
    privacy: { url: instance.privacyUrl ?? adminUrl("privacy"), locales: locales.privacy },
    imprint: { url: instance.imprintUrl ?? adminUrl("imprint"), locales: locales.imprint },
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
