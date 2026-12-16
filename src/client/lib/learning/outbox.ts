import type { SessionUpload } from "@shared/learning/upload"
import { apiFetch } from "@/lib/api"

// Answers are kept on the device until the server has them: each answer updates the running
// session's entry in the outbox, and finished sessions are sent from there. The outbox is sent
// at app start, when the device comes back online and when the tab becomes visible again (iOS
// has no background sync). A failed sign-in (401) keeps everything for after the next sign-in.
//
// The outbox lives in localStorage per account, so another account on the same browser never
// sends someone else's answers. A guest's last result lives in sessionStorage only: it is gone
// with the tab, unless the guest creates an account first (then it moves into the outbox).

export interface OutboxEntry {
  upload: SessionUpload
  /** A session still running in this tab; only closed sessions are sent. */
  open: boolean
}

const outboxKey = (userId: string) => `skylearn.outbox.${userId}`
const GUEST_KEY = "skylearn.guest-result"

function read(userId: string): OutboxEntry[] {
  try {
    const raw = localStorage.getItem(outboxKey(userId))
    const entries = raw ? (JSON.parse(raw) as OutboxEntry[]) : []
    return Array.isArray(entries) ? entries : []
  } catch {
    return []
  }
}

function write(userId: string, entries: OutboxEntry[]) {
  try {
    if (entries.length) localStorage.setItem(outboxKey(userId), JSON.stringify(entries))
    else localStorage.removeItem(outboxKey(userId))
  } catch {
    // Storage full or blocked: the session is still sent at its end while the tab is open.
  }
}

export function outboxEntries(userId: string): OutboxEntry[] {
  return read(userId)
}

/** Stores the latest state of a session (after every answer, and once more when it ends). */
export function putInOutbox(userId: string, upload: SessionUpload, open: boolean) {
  const entries = read(userId).filter((entry) => entry.upload.id !== upload.id)
  entries.push({ upload, open })
  write(userId, entries)
}

/** At app start no session runs yet: whatever is still open was left behind and is closed now. */
export function closeLeftoverSessions(userId: string) {
  const entries = read(userId)
  if (entries.some((entry) => entry.open)) write(userId, entries.map((entry) => ({ ...entry, open: false })))
}

export type FlushResult = "done" | "unauthorized" | "offline" | "nothing"

let flushing: Promise<FlushResult> | null = null

/** Sends every closed session; one at a time, never twice in parallel. */
export function flushOutbox(userId: string): Promise<FlushResult> {
  flushing ??= send(userId).finally(() => {
    flushing = null
  })
  return flushing
}

async function send(userId: string): Promise<FlushResult> {
  const pending = read(userId).filter((entry) => !entry.open)
  if (!pending.length) return "nothing"
  for (const entry of pending) {
    const { error } = await apiFetch<{ status: string }>("/api/sessions", { body: entry.upload })
    if (error?.status === 401) return "unauthorized"
    if (error && (error.status === 0 || error.status === 429 || error.status >= 500)) return "offline"
    // Saved, already saved, or refused for good (invalid): either way it leaves the outbox.
    if (error) console.warn("Session upload refused", entry.upload.id, error)
    write(
      userId,
      read(userId).filter((e) => e.upload.id !== entry.upload.id),
    )
  }
  return "done"
}

/** A guest's finished session, kept for this tab in case they create an account. */
export function keepGuestResult(upload: SessionUpload) {
  try {
    sessionStorage.setItem(GUEST_KEY, JSON.stringify(upload))
  } catch {
    // Nothing to keep then.
  }
}

export function guestResult(): SessionUpload | null {
  try {
    const raw = sessionStorage.getItem(GUEST_KEY)
    return raw ? (JSON.parse(raw) as SessionUpload) : null
  } catch {
    return null
  }
}

/** After sign-in: the guest's result joins the account's outbox. */
export function adoptGuestResult(userId: string): boolean {
  const upload = guestResult()
  if (!upload) return false
  putInOutbox(userId, upload, false)
  sessionStorage.removeItem(GUEST_KEY)
  return true
}
