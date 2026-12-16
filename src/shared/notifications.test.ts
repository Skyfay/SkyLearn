import { describe, expect, it } from "vitest"
import { DEFAULT_PREFERENCES, inQuietHours, isMinuteOfDay, isTimeZone, localTime, readPreferences, reminderDue } from "./notifications"

describe("localTime", () => {
  it("gives date and minute in the time zone", () => {
    const ms = Date.parse("2026-12-16T22:30:00Z")
    expect(localTime(ms, "Europe/Zurich")).toEqual({ date: "2026-12-16", minute: 23 * 60 + 30 })
    expect(localTime(ms, "Asia/Tokyo")).toEqual({ date: "2026-12-17", minute: 7 * 60 + 30 })
    expect(localTime(ms, "America/New_York")).toEqual({ date: "2026-12-16", minute: 17 * 60 + 30 })
  })

  it("follows daylight saving time", () => {
    expect(localTime(Date.parse("2026-07-01T16:00:00Z"), "Europe/Zurich").minute).toBe(18 * 60)
    expect(localTime(Date.parse("2026-12-01T16:00:00Z"), "Europe/Zurich").minute).toBe(17 * 60)
  })

  it("writes midnight as minute 0", () => {
    expect(localTime(Date.parse("2026-12-16T23:00:00Z"), "Europe/Zurich")).toEqual({ date: "2026-12-17", minute: 0 })
  })
})

describe("inQuietHours", () => {
  it("handles a period over midnight", () => {
    expect(inQuietHours(23 * 60, 22 * 60, 7 * 60)).toBe(true)
    expect(inQuietHours(3 * 60, 22 * 60, 7 * 60)).toBe(true)
    expect(inQuietHours(7 * 60, 22 * 60, 7 * 60)).toBe(false)
    expect(inQuietHours(12 * 60, 22 * 60, 7 * 60)).toBe(false)
  })

  it("handles a period within a day and none", () => {
    expect(inQuietHours(13 * 60, 12 * 60, 14 * 60)).toBe(true)
    expect(inQuietHours(14 * 60, 12 * 60, 14 * 60)).toBe(false)
    expect(inQuietHours(13 * 60, null, null)).toBe(false)
    expect(inQuietHours(13 * 60, 600, 600)).toBe(false)
  })
})

describe("reminderDue", () => {
  const at = (minute: number) => ({ date: "2026-12-16", minute })
  it("runs once from the reminder time on", () => {
    expect(reminderDue(at(17 * 60 + 45), 18 * 60, null)).toBe(false)
    expect(reminderDue(at(18 * 60), 18 * 60, null)).toBe(true)
    expect(reminderDue(at(18 * 60 + 15), 18 * 60, "2026-12-15")).toBe(true)
    expect(reminderDue(at(18 * 60 + 15), 18 * 60, "2026-12-16")).toBe(false)
  })

  it("does not fire hours late", () => {
    expect(reminderDue(at(21 * 60), 8 * 60, null)).toBe(false)
  })
})

describe("readPreferences", () => {
  it("falls back to the defaults", () => {
    expect(readPreferences(null)).toEqual(DEFAULT_PREFERENCES)
    expect(readPreferences("not json")).toEqual(DEFAULT_PREFERENCES)
  })

  it("keeps stored choices and ignores unknown keys", () => {
    const prefs = readPreferences(JSON.stringify({ award: { push: true }, review_due: { in_app: false, push: "yes" }, other: { push: true } }))
    expect(prefs.award).toEqual({ in_app: true, push: true })
    expect(prefs.review_due).toEqual({ in_app: false, push: true })
    expect(prefs).not.toHaveProperty("other")
  })
})

describe("validation", () => {
  it("accepts IANA zones only", () => {
    expect(isTimeZone("Europe/Zurich")).toBe(true)
    expect(isTimeZone("UTC")).toBe(true)
    expect(isTimeZone("Mars/Olympus")).toBe(false)
    expect(isTimeZone("")).toBe(false)
  })

  it("accepts minutes in steps of 15", () => {
    expect(isMinuteOfDay(0)).toBe(true)
    expect(isMinuteOfDay(1425)).toBe(true)
    expect(isMinuteOfDay(1440)).toBe(false)
    expect(isMinuteOfDay(10)).toBe(false)
    expect(isMinuteOfDay(-15)).toBe(false)
  })
})
