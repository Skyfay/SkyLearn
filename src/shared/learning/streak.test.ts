import { describe, expect, it } from "vitest"
import { daysBefore, localDay, streak } from "./streak"

describe("streak", () => {
  it("counts days in a row up to today", () => {
    expect(streak(["2026-12-14", "2026-12-15", "2026-12-16"], "2026-12-16")).toEqual({ current: 3, record: 3, today: true })
  })

  it("keeps a streak that ended yesterday until today is over", () => {
    expect(streak(["2026-12-14", "2026-12-15"], "2026-12-16")).toEqual({ current: 2, record: 2, today: false })
  })

  it("drops a streak after a missed day but keeps the record", () => {
    expect(streak(["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-14"], "2026-12-16")).toEqual({ current: 0, record: 4, today: false })
  })

  it("works across months and with unsorted, repeated dates", () => {
    expect(streak(["2026-12-01", "2026-11-30", "2026-11-30", "2026-11-29"], "2026-12-01")).toEqual({ current: 3, record: 3, today: true })
    expect(streak([], "2026-12-01")).toEqual({ current: 0, record: 0, today: false })
  })

  it("computes local dates", () => {
    expect(localDay(Date.parse("2026-12-15T23:30:00Z"), 60)).toBe("2026-12-16")
    expect(daysBefore("2026-03-01", 1)).toBe("2026-02-28")
  })
})
