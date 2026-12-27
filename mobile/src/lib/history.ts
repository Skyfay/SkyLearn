import { openDatabaseSync } from "expo-sqlite"
import type { SessionUpload } from "@shared/learning/upload"
import { createStore } from "./store"

// The learning history: every session with its answers, in the form the server takes them
// (POST /api/sessions). A finished one never changes, and everything else is worked out from
// them, so a later sync only has to exchange the sessions a side does not have yet.

const db = openDatabaseSync("skylearn.db")
db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS session (id TEXT PRIMARY KEY, finished_at INTEGER NOT NULL, upload TEXT NOT NULL);
`)

const load = () => db.getAllSync<{ upload: string }>("SELECT upload FROM session ORDER BY finished_at").map((row) => JSON.parse(row.upload) as SessionUpload)

/** The finished sessions, oldest first. One the app was closed in counts with the answers it had. */
export const history = createStore<SessionUpload[]>(load())

/** Stores a session after every answer. `history` follows once it is over. */
export function keepSession(upload: SessionUpload, open: boolean) {
  db.runSync("INSERT OR REPLACE INTO session (id, finished_at, upload) VALUES (?, ?, ?)", upload.id, upload.finishedAt, JSON.stringify(upload))
  if (!open) history.set([...history.get().filter((session) => session.id !== upload.id), upload])
}
