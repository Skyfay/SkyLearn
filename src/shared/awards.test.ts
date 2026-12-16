import { describe, expect, it } from "vitest"
import { gemStone, gemTier, nextGem } from "./awards"

describe("gem tiers", () => {
  it("maps percentages to the five tiers", () => {
    expect(gemTier(0)).toBe(0)
    expect(gemTier(49.9)).toBe(0)
    expect(gemTier(50)).toBe(1)
    expect(gemTier(69.9)).toBe(1)
    expect(gemTier(70)).toBe(2)
    expect(gemTier(80)).toBe(3)
    expect(gemTier(97.8)).toBe(4)
    expect(gemTier(99.9)).toBe(4)
    expect(gemTier(100)).toBe(5)
  })

  it("names the stones", () => {
    expect(gemStone(0)).toBeNull()
    expect(gemStone(1)).toBe("topaz")
    expect(gemStone(5)).toBe("diamond")
  })

  it("says how far the next tier is", () => {
    expect(nextGem(83)).toEqual({ tier: 4, missing: 7 })
    expect(nextGem(97.8)).toEqual({ tier: 5, missing: 2.2 })
    expect(nextGem(12)).toEqual({ tier: 1, missing: 38 })
    expect(nextGem(100)).toBeNull()
  })
})
