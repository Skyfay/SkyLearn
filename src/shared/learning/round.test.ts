import { describe, expect, it } from "vitest"
import { planRound } from "./round"

const group = (id: string, count: number, from = 0) => ({ id, cards: Array.from({ length: count }, (_, i) => ({ key: `${id}${i}`, due: from + count - i })) })
const counts = (round: { group: { id: string }; keys: string[] }[]) => Object.fromEntries(round.map(({ group, keys }) => [group.id, keys.length]))

describe("planRound", () => {
  it("takes everything when it fits into one round", () => {
    expect(counts(planRound([group("a", 9), group("b", 4)]))).toEqual({ a: 9, b: 4 })
    expect(planRound([])).toEqual([])
    expect(planRound([group("a", 0)])).toEqual([])
  })

  it("shares a full round between the topics by what is due", () => {
    const round = planRound([group("flags", 46), group("cantons", 9), group("countries", 4)])
    expect(counts(round)).toEqual({ flags: 16, cantons: 3, countries: 1 })
  })

  it("fills the round exactly and leaves no topic out while there is room", () => {
    for (let n = 1; n <= 30; n++) {
      const groups = Array.from({ length: n }, (_, i) => group(`g${i}_`, 1 + ((i * 7) % 13), i))
      const round = planRound(groups)
      const total = groups.reduce((sum, g) => sum + g.cards.length, 0)
      expect(round.reduce((sum, { keys }) => sum + keys.length, 0)).toBe(Math.min(20, total))
      expect(round).toHaveLength(Math.min(20, n))
      for (const { group: g, keys } of round) {
        expect(keys.length).toBeGreaterThan(0)
        expect(keys.length).toBeLessThanOrEqual(g.cards.length)
      }
    }
  })

  it("asks the longest overdue cards first", () => {
    expect(planRound([group("a", 5)], 2)[0].keys).toEqual(["a4", "a3"])
  })
})
