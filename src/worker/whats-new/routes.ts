import { Hono } from "hono"
import contentIndex from "virtual:skylearn/content-index"
import type { AppEnv } from "../app"
import { currentUser, readJson } from "../current-user"
import { loadSeenPacks, markPacksSeen } from "../db/whats-new"
import { packChanges } from "./changes"

// "What's new": after an update the app shows a signed-in learner the packs that came out (or
// grew) since they last closed that notice. What they have seen is stored per account, so closing
// it on one device closes it on all.
//
//   GET  /api/whats-new        { packs: [{ pack, isNew, added }] } not seen yet; the first call of
//                              an account records the content it starts with and answers nothing
//   POST /api/whats-new/seen   { packs: string[] }: mark these packs seen with their current size

export const whatsNew = new Hono<AppEnv>()

/** Item count of every pack this version ships. */
const currentCounts: Readonly<Record<string, number>> = Object.fromEntries(Object.entries(contentIndex.packs).map(([id, pack]) => [id, pack.items.length]))

/** Every pack id fits, with room for long ids. */
const MAX_BODY_BYTES = 64 * 1024

whatsNew.get("/", async (c) => {
  const user = await currentUser(c)
  if (!user) return c.json({ code: "UNAUTHORIZED" }, 401)
  const seen = await loadSeenPacks(c.var.prisma, user.id)
  if (seen.size === 0) {
    // A new account: everything there is now is not news. Accounts from before this feature got
    // the packs of v1.0.0 in migration 0021_seen_packs.
    await markPacksSeen(c.var.prisma, user.id, currentCounts, true)
    return c.json({ packs: [] })
  }
  return c.json({ packs: packChanges(currentCounts, seen) })
})

whatsNew.post("/seen", async (c) => {
  const user = await currentUser(c)
  if (!user) return c.json({ code: "UNAUTHORIZED" }, 401)
  const read = await readJson(c, MAX_BODY_BYTES)
  if ("response" in read) return read.response
  const body = read.body
  const packs = body && typeof body === "object" && "packs" in body ? body.packs : undefined
  if (!Array.isArray(packs) || !packs.every((id) => typeof id === "string")) return c.json({ code: "INVALID_BODY" }, 400)
  // Unknown ids (a pack this version no longer ships) are skipped.
  const counts = Object.fromEntries(packs.filter((id: string) => Object.hasOwn(currentCounts, id)).map((id: string) => [id, currentCounts[id]]))
  await markPacksSeen(c.var.prisma, user.id, counts)
  return c.json({ packs: Object.keys(counts) })
})
