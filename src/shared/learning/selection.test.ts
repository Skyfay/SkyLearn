import { describe, expect, it } from "vitest"
import { cardId, isSelected, packCardIds, selectedPacks } from "./selection.ts"

describe("learn today selection", () => {
  it("takes started packs unless the learner left them out, and added packs", () => {
    const started = new Set(["flags-europe", "countries-europe"])
    const choices = { "countries-europe": false, "capitals-asia": true }
    expect(isSelected("flags-europe", started, choices)).toBe(true)
    expect(isSelected("countries-europe", started, choices)).toBe(false)
    expect(isSelected("capitals-asia", started, choices)).toBe(true)
    expect(isSelected("flags-africa", started, choices)).toBe(false)
    expect(selectedPacks(["capitals-asia", "countries-europe", "flags-africa", "flags-europe"], started, choices)).toEqual(["capitals-asia", "flags-europe"])
  })

  it("counts a card once where packs overlap", () => {
    const europe = { dataset: "countries", items: ["ch", "de"], exercises: [{ id: "locate-on-map" }] }
    const world = { dataset: "countries", items: ["ch", "de", "jp"], exercises: [{ id: "locate-on-map" }, { id: "flag-to-name" }] }
    const ids = packCardIds([europe, world])
    expect(ids.size).toBe(6)
    expect(ids.has(cardId("countries", "flag-to-name", "jp"))).toBe(true)
    expect(packCardIds([]).size).toBe(0)
  })
})
