import type { Context } from "hono"
import { Hono } from "hono"
import contentIndex from "virtual:skylearn/content-index"
import { loadScheduler } from "@shared/learning/fsrs"
import { checkUpload, sessionUploadSchema } from "@shared/learning/upload"
import type { AppEnv } from "../app"
import { currentUser } from "../current-user"
import { loadAllCardStates, loadBests, loadCardStates, saveSession } from "../db/learning"
import { loadLearnSelection, loadPins, setLearnChoice, setPin } from "../db/selection"
import { loadLearnerStats } from "../db/stats"
import { hitThrottle } from "../db/throttle"
import { notify } from "../notifications/service"

// The learning API. Content is static; the client asks the API only for its progress and to store
// a finished session.
//
//   GET  /api/progress            card states of the signed-in user in every dataset, by dataset
//   GET  /api/progress/:dataset   card states of the signed-in user in one dataset
//   GET  /api/bests/:pack         personal bests of the signed-in user in one pack
//   GET  /api/stats               daily totals, all bests (gems) and frequent mix-ups of the signed-in user
//   POST /api/sessions            store a finished session (idempotent by session id)
//   GET  /api/learn-today         packs started so far and the learner's own choices for "Learn today"
//   POST /api/learn-today/:pack   { included: boolean }: add a pack to "Learn today" or leave it out
//   GET  /api/pins                the packs pinned to the sidebar, in the order they were pinned
//   POST /api/pins/:pack          { pinned: boolean }: pin a pack or unpin it

export const learning = new Hono<AppEnv>()

/** Largest accepted upload body: 500 answers of about 250 bytes, with room to spare. */
const MAX_BODY_BYTES = 256 * 1024

/** Answers one account may store per 24 hours (POST /api/sessions). */
const DAILY_ANSWER_LIMIT = 20_000

/** The signed-in learner, or null (see currentUser). */
async function learner(c: Context<AppEnv>): Promise<string | null> {
  return (await currentUser(c))?.id ?? null
}

const unauthorized = (c: Context<AppEnv>) => c.json({ code: "UNAUTHORIZED" }, 401)

// One request for all datasets: the start page and the topics need every pack's progress, and a
// request per dataset would grow with the content (and count against the rate limit).
learning.get("/progress", async (c) => {
  const userId = await learner(c)
  if (!userId) return unauthorized(c)
  const datasets = await loadAllCardStates(c.var.prisma, userId, Object.keys(contentIndex.datasets))
  return c.json({ now: Date.now(), datasets })
})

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

learning.get("/learn-today", async (c) => {
  const userId = await learner(c)
  if (!userId) return unauthorized(c)
  const { started, last, choices } = await loadLearnSelection(c.var.prisma, userId)
  // Packs no longer shipped are left out.
  const known = (id: string) => Object.hasOwn(contentIndex.packs, id)
  const shipped = <T,>(record: Record<string, T>) => Object.fromEntries(Object.entries(record).filter(([id]) => known(id)))
  return c.json({ started: started.filter(known), last: shipped(last), choices: shipped(choices) })
})

learning.post("/learn-today/:pack", async (c) => {
  const userId = await learner(c)
  if (!userId) return unauthorized(c)
  const pack = c.req.param("pack")
  if (!Object.hasOwn(contentIndex.packs, pack)) return c.json({ code: "NOT_FOUND" }, 404)
  if (!c.req.header("content-type")?.toLowerCase().startsWith("application/json")) return c.json({ code: "UNSUPPORTED_MEDIA_TYPE" }, 415)
  const body: unknown = await c.req.json().catch(() => null)
  const included = body && typeof body === "object" && "included" in body ? body.included : undefined
  if (typeof included !== "boolean") return c.json({ code: "INVALID_BODY" }, 400)
  await setLearnChoice(c.var.prisma, userId, pack, included)
  return c.json({ pack, included })
})

learning.get("/pins", async (c) => {
  const userId = await learner(c)
  if (!userId) return unauthorized(c)
  const pins = await loadPins(c.var.prisma, userId)
  return c.json({ pins: pins.filter((id) => Object.hasOwn(contentIndex.packs, id)) })
})

learning.post("/pins/:pack", async (c) => {
  const userId = await learner(c)
  if (!userId) return unauthorized(c)
  const pack = c.req.param("pack")
  if (!Object.hasOwn(contentIndex.packs, pack)) return c.json({ code: "NOT_FOUND" }, 404)
  if (!c.req.header("content-type")?.toLowerCase().startsWith("application/json")) return c.json({ code: "UNSUPPORTED_MEDIA_TYPE" }, 415)
  const body: unknown = await c.req.json().catch(() => null)
  const pinned = body && typeof body === "object" && "pinned" in body ? body.pinned : undefined
  if (typeof pinned !== "boolean") return c.json({ code: "INVALID_BODY" }, 400)
  if (!(await setPin(c.var.prisma, userId, pack, pinned))) return c.json({ code: "TOO_MANY_PINS" }, 409)
  return c.json({ pack, pinned })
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

  // Far above what anyone answers in a day (20,000 answers at 3 seconds each are 16 hours); it
  // only stops scripts that would fill the shared database. A 429 keeps the session in the
  // client's outbox, so nothing is lost.
  const daily = await hitThrottle(c.var.prisma, `answers:${userId}`, DAILY_ANSWER_LIMIT, 86_400, upload.answers.length)
  if (!daily.allowed) {
    return c.json({ code: "DAILY_ANSWER_LIMIT", retryAfter: daily.retryAfter }, 429, { "Retry-After": String(daily.retryAfter) })
  }

  const pack = contentIndex.packs[upload.packId]
  const result = await saveSession(c.env.DB, c.var.prisma, await loadScheduler(), userId, pack.dataset, upload, pack.items, pack.trialSize)
  if (result.status === "conflict") return c.json({ code: "CONFLICT" }, 409)
  if (result.status === "duplicate") return c.json({ status: "duplicate" })
  if (result.gem) {
    const { packId, tier, percent, difficulty } = result.gem
    c.var.background(notify(c.env, c.var.prisma, { userId, type: "award", data: { pack: packId, tier, percent, difficulty }, url: `/topics/${packId}` }))
  }
  return c.json({ status: "saved", cards: result.cards })
})
