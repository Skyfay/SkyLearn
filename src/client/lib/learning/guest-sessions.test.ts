import { describe, expect, it } from "vitest"
import { UPLOAD_LIMITS, type SessionUpload } from "@shared/learning/upload"
import { GUEST_ANSWER_LIMIT, trimGuestSessions } from "./guest-sessions"

const now = Date.UTC(2026, 11, 17)
const answer = { itemKey: "ch", exerciseId: "name", module: "multiple-choice" as const, correct: true, rating: 3, givenKey: null, durationMs: 1000, answeredAt: now }

function session(id: string, finishedAt: number, answers: number): SessionUpload {
  return {
    id,
    packId: "europe",
    mode: "learn",
    startedAt: finishedAt - 60_000,
    finishedAt,
    locale: "de",
    contentVersion: 1,
    utcOffset: 60,
    answers: Array.from({ length: answers }, () => answer),
  }
}

describe("trimGuestSessions", () => {
  it("keeps every session within the limit, oldest first", () => {
    const sessions = [session("b", now - 1000, 10), session("a", now - 5000, 10), session("c", now, 10)]
    expect(trimGuestSessions(sessions, now).map((s) => s.id)).toEqual(["a", "b", "c"])
  })

  it("drops the oldest sessions once the answers exceed the limit", () => {
    const sessions = [session("old", now - 3000, 200), session("mid", now - 2000, 200), session("new", now - 1000, 200)]
    const kept = trimGuestSessions(sessions, now)
    expect(kept.map((s) => s.id)).toEqual(["mid", "new"])
    expect(kept.reduce((sum, s) => sum + s.answers.length, 0)).toBeLessThanOrEqual(GUEST_ANSWER_LIMIT)
  })

  it("drops sessions the server would refuse as too old", () => {
    const sessions = [session("stale", now - UPLOAD_LIMITS.maxAgeMs, 5), session("fresh", now - 1000, 5)]
    expect(trimGuestSessions(sessions, now).map((s) => s.id)).toEqual(["fresh"])
  })
})
