import type { Context } from "hono"
import { Hono } from "hono"
import { z } from "zod"
import { PROFILE_SECTIONS, type ProfileSettings } from "@shared/profile"
import { isLocale } from "../../client/paraglide/runtime.js"
import type { AppEnv } from "../app"
import { currentUser, readJson } from "../current-user"
import { findProfileSettings, lastDiamondAt, saveProfileSettings, saveShareHint } from "../db/profile"
import { instanceFromEnv, loadContentIndex } from "../html"
import { seoSettings } from "../seo/pages"
import { accentOf, renderProfileImage } from "./og"
import { loadPublicProfile, ogFacts } from "./service"

// The public profile.
//
//   GET  /api/profile                  the signed-in user's profile settings and whether to offer sharing
//   POST /api/profile                  { enabled, indexable, sections }
//   POST /api/profile/hint             { action: "later" | "never" }  answer the "share your profile?" hint
//   GET  /api/users/:username          a public profile (404, the same for every reason, when there is none)
//   GET  /api/users/:username/og.png   its link preview image, 1200 × 630 (?lang=<locale>)

export const profile = new Hono<AppEnv>()

const MAX_BODY_BYTES = 2 * 1024

const unauthorized = (c: Context<AppEnv>) => c.json({ code: "UNAUTHORIZED" }, 401)
const invalid = (c: Context<AppEnv>) => c.json({ code: "INVALID_BODY" }, 400)
/** One answer for unknown, private, unfinished and banned accounts, so none can be told apart. */
const notFound = (c: Context<AppEnv>) => c.json({ code: "NOT_FOUND" }, 404)

const settingsSchema = z.strictObject({
  enabled: z.boolean(),
  indexable: z.boolean(),
  sections: z.strictObject(Object.fromEntries(PROFILE_SECTIONS.map((section) => [section, z.boolean()])) as Record<(typeof PROFILE_SECTIONS)[number], z.ZodBoolean>),
})

const hintSchema = z.strictObject({ action: z.enum(["later", "never"]) })

profile.get("/profile", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const [stored, diamond] = await Promise.all([findProfileSettings(c.var.prisma, user.id), lastDiamondAt(c.var.prisma, user.id)])
  const { hintSnoozedAt, hintDismissed, ...settings } = stored
  // Offered once there is a diamond, while the profile is private, until "don't ask again"; "later"
  // waits for the next diamond.
  const offer = !settings.enabled && !hintDismissed && !!diamond && (!hintSnoozedAt || diamond > hintSnoozedAt)
  return c.json({ settings: settings satisfies ProfileSettings, shareHint: offer ? (hintSnoozedAt ? "next" : "first") : null })
})

profile.post("/profile", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const read = await readJson(c, MAX_BODY_BYTES)
  if ("response" in read) return read.response
  const parsed = settingsSchema.safeParse(read.body)
  if (!parsed.success) return invalid(c)
  await saveProfileSettings(c.var.prisma, user.id, parsed.data)
  return c.json({ settings: parsed.data })
})

profile.post("/profile/hint", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const read = await readJson(c, MAX_BODY_BYTES)
  if ("response" in read) return read.response
  const parsed = hintSchema.safeParse(read.body)
  if (!parsed.success) return invalid(c)
  await saveShareHint(c.var.prisma, user.id, parsed.data.action, new Date())
  return c.json({ ok: true })
})

profile.get("/users/:username", async (c) => {
  const loaded = await loadPublicProfile(c.var.prisma, c.req.param("username"))
  if (!loaded) return notFound(c)
  return c.json(loaded.profile)
})

profile.get("/users/:username/og.png", async (c) => {
  const loaded = await loadPublicProfile(c.var.prisma, c.req.param("username"))
  if (!loaded) return notFound(c)
  const lang = c.req.query("lang")
  const locale = lang && isLocale(lang) ? lang : "en"
  const instance = instanceFromEnv(c.env)
  const settings = seoSettings(c.env, c.req.raw)
  const packs = loaded.profile.topics?.length ? await loadContentIndex(c.req.raw, c.env) : null
  const png = await renderProfileImage(ogFacts(loaded.profile, instance, new URL(settings.origin).host, locale, packs), accentOf(instance))
  return c.body(png as Uint8Array<ArrayBuffer>, 200, {
    "Content-Type": "image/png",
    // The address changes with the picture (?v=); an hour keeps a profile switched off from lingering long.
    "Cache-Control": "public, max-age=3600",
  })
})
