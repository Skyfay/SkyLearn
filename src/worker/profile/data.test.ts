import { describe, expect, it } from "vitest"
import { DEFAULT_SECTIONS } from "@shared/profile"
import { loadScheduler } from "@shared/learning/fsrs"
import type { ContentIndex } from "@shared/learning/upload"
import type { ProfileSource, PublicOwner } from "../db/profile"
import { buildProfile } from "./data"

const index: ContentIndex = {
  datasets: { countries: { version: 1, items: ["ch", "de"] } },
  packs: { "countries-europe": { dataset: "countries", items: ["ch", "de"], exercises: [{ id: "name", modules: ["choice"] }] } },
}

const source: ProfileSource = {
  days: [],
  dayCount: 0,
  firstDay: null,
  bests: [{ packId: "countries-europe", scorePercent: 100 }],
  started: ["countries-europe"],
  cards: new Map(),
  timezone: null,
}

const owner = (gems: boolean): PublicOwner => ({
  id: "u1",
  username: "dummy",
  createdAt: new Date("2026-01-01T00:00:00Z"),
  indexable: false,
  sections: { ...DEFAULT_SECTIONS, gems },
  updatedAt: new Date("2026-01-01T00:00:00Z"),
})

describe("public profile", () => {
  it("shows a topic's gem only with the gems section", async () => {
    const sched = await loadScheduler()
    const now = Date.parse("2026-06-01T12:00:00Z")
    const shown = buildProfile(owner(true), source, index, sched, now)
    expect(shown.topics?.[0].gem).toBe(5)
    const hidden = buildProfile(owner(false), source, index, sched, now)
    expect(hidden.gems).toBeUndefined()
    expect(hidden.topics?.[0].gem).toBe(0)
  })
})
