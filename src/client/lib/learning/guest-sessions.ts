import { UPLOAD_LIMITS, type SessionUpload } from "@shared/learning/upload"

// A guest's finished sessions, kept in localStorage on this device until the guest has an account.
// A new account takes them along without asking: the registration marks them in /welcome
// (claimGuestSessions), and the app adopts them once setup is finished. Signing in to an account
// that already existed asks first, because the device may be shared and the answers may belong to
// someone else. The newest sessions are kept up to GUEST_ANSWER_LIMIT answers; sessions the server
// would refuse as too old are dropped.

const KEY = "skylearn.guest-sessions"
/** Until December 2026 a guest kept only the last session, in sessionStorage. */
const LEGACY_KEY = "skylearn.guest-result"

export const GUEST_ANSWER_LIMIT = 500
/** A day of margin, so a session is not refused for its age between adoption and upload. */
const MAX_AGE_MS = UPLOAD_LIMITS.maxAgeMs - 86_400_000

interface GuestStore {
  sessions: SessionUpload[]
  /** The account whose registration started on this device with these sessions. */
  claimedBy?: string
}

/** The newest sessions that fit the limits, oldest first. */
export function trimGuestSessions(sessions: SessionUpload[], now: number): SessionUpload[] {
  const recent = sessions.filter((s) => s.startedAt >= now - MAX_AGE_MS).sort((a, b) => b.finishedAt - a.finishedAt)
  const kept: SessionUpload[] = []
  let answers = 0
  for (const session of recent) {
    if (answers + session.answers.length > GUEST_ANSWER_LIMIT) break
    answers += session.answers.length
    kept.push(session)
  }
  return kept.reverse()
}

function read(): GuestStore {
  let store: GuestStore = { sessions: [] }
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? (JSON.parse(raw) as GuestStore) : null
    if (parsed && Array.isArray(parsed.sessions)) store = parsed
  } catch {
    // Unreadable: start empty.
  }
  try {
    const legacy = sessionStorage.getItem(LEGACY_KEY)
    if (legacy) {
      sessionStorage.removeItem(LEGACY_KEY)
      const upload = JSON.parse(legacy) as SessionUpload
      if (!store.sessions.some((s) => s.id === upload.id)) store = { ...store, sessions: [...store.sessions, upload] }
      write(store)
    }
  } catch {
    // Nothing to take over.
  }
  return { ...store, sessions: trimGuestSessions(store.sessions, Date.now()) }
}

function write(store: GuestStore) {
  try {
    if (store.sessions.length) localStorage.setItem(KEY, JSON.stringify(store))
    else localStorage.removeItem(KEY)
  } catch {
    // Storage full or blocked: the result stays on screen, nothing more.
  }
}

/** Every session the guest finished on this device, oldest first. */
export function guestSessions(): SessionUpload[] {
  return read().sessions
}

/** Keeps a guest's finished session (again with the same id after more answers). */
export function keepGuestSession(upload: SessionUpload) {
  const store = read()
  const sessions = trimGuestSessions([...store.sessions.filter((s) => s.id !== upload.id), upload], Date.now())
  write({ ...store, sessions })
}

/** During the setup of a new account: the guest sessions on this device are its owner's. */
export function claimGuestSessions(userId: string) {
  const store = read()
  if (store.sessions.length && store.claimedBy !== userId) write({ ...store, claimedBy: userId })
}

export interface GuestOffer {
  sessions: SessionUpload[]
  answers: number
  /** The account was created here with these sessions: take them without asking. */
  claimed: boolean
}

/** What a signed-in account could take over from the guest on this device, or null. */
export function guestOffer(userId: string): GuestOffer | null {
  const store = read()
  if (!store.sessions.length) return null
  return {
    sessions: store.sessions,
    answers: store.sessions.reduce((sum, s) => sum + s.answers.length, 0),
    claimed: store.claimedBy === userId,
  }
}

/** Removes the guest sessions (after they moved to an account, or were declined). */
export function clearGuestSessions() {
  write({ sessions: [] })
}
