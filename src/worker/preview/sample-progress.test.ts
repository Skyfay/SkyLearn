import { describe, expect, it } from "vitest"
import { checkUpload, type ContentIndex } from "@shared/learning/upload"
import { sampleSessions } from "./sample-progress"

const gods = Array.from({ length: 13 }, (_, i) => `god-${i}`)
const planets = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"]
const contentIndex: ContentIndex = {
  datasets: { "greek-gods": { version: 3, items: [...gods, "hestia"] }, planets: { version: 1, items: planets } },
  packs: {
    "greek-major-gods": { dataset: "greek-gods", items: gods, exercises: [{ id: "domain-to-name", modules: ["multiple-choice", "type-in"] }] },
    "planets-order": { dataset: "planets", items: planets, exercises: [{ id: "order", modules: ["order"] }, { id: "name", modules: ["multiple-choice"] }] },
    "flags-europe": { dataset: "planets", items: ["earth"], exercises: [{ id: "x", modules: ["multiple-choice"] }] },
  },
}

describe("sample progress of the preview test account", () => {
  const now = Date.UTC(2026, 11, 20, 12)
  const sessions = sampleSessions(contentIndex, now)

  it("passes the same checks as a real upload", () => {
    expect(sessions.length).toBeGreaterThan(5)
    for (const { upload } of sessions) expect(checkUpload(upload, contentIndex, now)).toBeNull()
  })

  it("skips packs it cannot use", () => {
    expect(new Set(sessions.map(({ upload }) => upload.packId))).toEqual(new Set(["greek-major-gods", "planets-order"]))
  })

  it("is in order and includes a complete time trial", () => {
    const starts = sessions.map(({ upload }) => upload.startedAt)
    expect(starts).toEqual([...starts].sort((a, b) => a - b))
    expect(new Set(sessions.map(({ upload }) => upload.id)).size).toBe(sessions.length)
    expect(sessions.some(({ upload }) => upload.format === "time-trial")).toBe(true)
  })
})
