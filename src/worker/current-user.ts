import type { Context } from "hono"
import type { AppEnv } from "./app"
import { readBoundedBody } from "./body"
import { findAuthEpoch } from "./db/accounts"

// The signed-in user of a request to SkyLearn's own API (outside /api/auth). Sessions restricted
// to setup or recovery and sessions from an older auth epoch (left over from before a recovery)
// are refused, as in the auth endpoints.

export interface CurrentUser {
  id: string
  role: string | null
  sessionId: string
  sessionCreatedAt: Date
  /** The auth epoch the session was checked against. Writes that must not outlive a recovery store this, not a fresh read. */
  authEpoch: number
}

export async function currentUser(c: Context<AppEnv>): Promise<CurrentUser | null> {
  const current = await c.var.auth.api.getSession({ headers: c.req.raw.headers }).catch(() => null)
  if (!current) return null
  const session = current.session as { id: string; createdAt: Date; restriction?: string | null; authEpoch?: number }
  if (session.restriction) return null
  const epoch = await findAuthEpoch(c.var.prisma, current.user.id)
  if (epoch === null || epoch !== (session.authEpoch ?? 0)) return null
  return { id: current.user.id, role: (current.user as { role?: string | null }).role ?? null, sessionId: session.id, sessionCreatedAt: new Date(session.createdAt), authEpoch: epoch }
}

/** JSON body of a POST, or a response that refuses it. Only JSON: a cross-site form cannot send it without a CORS preflight. */
export async function readJson(c: Context<AppEnv>, maxBytes: number): Promise<{ body: unknown } | { response: Response }> {
  if (!c.req.header("content-type")?.toLowerCase().startsWith("application/json")) return { response: c.json({ code: "UNSUPPORTED_MEDIA_TYPE" }, 415) }
  // Counted while it arrives: a declared or streamed body over the limit is never buffered whole.
  const bytes = await readBoundedBody(c.req.raw, maxBytes).catch(() => null)
  if (!bytes) return { response: c.json({ code: "TOO_LARGE" }, 413) }
  try {
    return { body: JSON.parse(new TextDecoder().decode(bytes)) }
  } catch {
    return { response: c.json({ code: "INVALID_BODY" }, 400) }
  }
}
