import type { Context } from "hono"
import { Hono } from "hono"
import contentIndex from "virtual:skylearn/content-index"
import { loadScheduler } from "@shared/learning/fsrs"
import { checkUpload, sessionUploadSchema } from "@shared/learning/upload"
import type { AppEnv } from "../app"
import { findAuthEpoch } from "../db/accounts"
import { loadBests, loadCardStates, saveSession } from "../db/learning"
import { loadLearnerStats } from "../db/stats"

// The learning API. Content is static; the client asks the API only for its progress and to store
// a finished session.
//
//   GET  /api/progress/:dataset   card states of the signed-in user in one dataset
//   GET  /api/bests/:pack         personal bests of the signed-in user in one pack
//   GET  /api/stats               daily totals, all bests (gems) and frequent mix-ups of the signed-in user
//   POST /api/sessions            store a finished session (idempotent by session id)

export const learning = new Hono<AppEnv>()

/** Largest accepted upload body: 500 answers of about 250 bytes, with room to spare. */
const MAX_BODY_BYTES = 256 * 1024

/**
 * The signed-in learner, or null. Sessions restricted to setup or recovery and sessions from an
 * older auth epoch (left over from before a recovery) are refused, as in the auth endpoints.
 */
async function learner(c: Context<AppEnv>): Promise<string | null> {
  const current = await c.var.auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null)
  if (!current) return null
  const session = current.session as { restriction?: string | null; authEpoch?: number }
  if (session.restriction) return null
  const epoch = await findAuthEpoch(c.var.prisma, current.user.id)
  if (epoch === null || epoch !== (session.authEpoch ?? 0)) return null
  return current.user.id
}

const unauthorized = (c: Context<AppEnv>) => c.json({ code: "UNAUTHORIZED" }, 401)

learning.get("/progress/:dataset", async (c) => {
  const userId = await learner(c)
  if (!userId) return unauthorized(c)
  const dataset = c.req.param("dataset")
  if (!Object.hasOwn(contentIndex.datasets, dataset)) return c.json({ code: "NOT_FOUND" }, 404)
  const cards = await loadCardStates(c.var.prisma, userId, dataset)
  return c.json({ dataset, now: Date.now(), cards })
})

learning.get("/bests/:pack", async (c) => {
  const userId = await learner(c)
  if (!userId) return unauthorized(c)
  const pack = c.req.param("pack")
  if (!Object.hasOwn(contentIndex.packs, pack)) return c.json({ code: "NOT_FOUND" }, 404)
  return c.json({ pack, bests: await loadBests(c.var.prisma, userId, pack) })
})

learning.get("/stats", async (c) => {
  const userId = await learner(c)
  if (!userId) return unauthorized(c)
  return c.json(await loadLearnerStats(c.var.prisma, userId))
})

learning.post("/sessions", async (c) => {
  const userId = await learner(c)
  if (!userId) return unauthorized(c)

  // JSON only: a cross-site form cannot send it without a CORS preflight, which this API never allows.
  if (!c.req.header("content-type")?.toLowerCase().startsWith("application/json")) return c.json({ code: "UNSUPPORTED_MEDIA_TYPE" }, 415)
  const length = Number(c.req.header("content-length") ?? 0)
  if (length > MAX_BODY_BYTES) return c.json({ code: "TOO_LARGE" }, 413)
  const text = await c.req.text()
  if (text.length > MAX_BODY_BYTES) return c.json({ code: "TOO_LARGE" }, 413)
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return c.json({ code: "INVALID_BODY" }, 400)
  }
  const parsed = sessionUploadSchema.safeParse(body)
  if (!parsed.success) return c.json({ code: "INVALID_BODY" }, 400)
  const upload = parsed.data
  const problem = checkUpload(upload, contentIndex, Date.now())
  if (problem) return c.json({ code: "INVALID_SESSION", reason: problem }, 422)

  const pack = contentIndex.packs[upload.packId]
  const result = await saveSession(c.env.DB, c.var.prisma, await loadScheduler(), userId, pack.dataset, upload, pack.items)
  if (result.status === "conflict") return c.json({ code: "CONFLICT" }, 409)
  if (result.status === "duplicate") return c.json({ status: "duplicate" })
  return c.json({ status: "saved", cards: result.cards })
})
