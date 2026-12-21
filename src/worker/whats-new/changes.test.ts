import { describe, expect, it } from "vitest"
import { packChanges } from "./changes"

describe("packChanges", () => {
  it("lists new and grown packs in content order", () => {
    const seen = new Map([
      ["flags-europe", 46],
      ["quiz-all", 100],
      ["planets-order", 8],
    ])
    expect(packChanges({ "states-usa": 50, "flags-europe": 46, "quiz-all": 120, "planets-order": 8 }, seen)).toEqual([
      { pack: "states-usa", isNew: true, added: 50 },
      { pack: "quiz-all", isNew: false, added: 20 },
    ])
  })

  it("ignores packs that shrank or are gone", () => {
    expect(packChanges({ "quiz-all": 90 }, new Map([["quiz-all", 100], ["old-pack", 5]]))).toEqual([])
  })
})
