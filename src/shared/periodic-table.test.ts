import { describe, expect, it } from "vitest"
import { periodicCell } from "./periodic-table"

describe("periodic table layout", () => {
  it("places the main groups", () => {
    expect(periodicCell(1)).toMatchObject({ row: 1, column: 1, group: 1 })
    expect(periodicCell(2)).toMatchObject({ row: 1, column: 18 })
    expect(periodicCell(5)).toMatchObject({ row: 2, column: 13 })
    expect(periodicCell(18)).toMatchObject({ row: 3, column: 18 })
    expect(periodicCell(26)).toMatchObject({ row: 4, column: 8, group: 8 })
    expect(periodicCell(54)).toMatchObject({ row: 5, column: 18 })
  })

  it("puts the lanthanides and actinides in rows of their own", () => {
    expect(periodicCell(56)).toMatchObject({ row: 6, column: 2 })
    expect(periodicCell(57)).toMatchObject({ row: 9, column: 3, period: 6, group: null })
    expect(periodicCell(71)).toMatchObject({ row: 9, column: 17 })
    expect(periodicCell(72)).toMatchObject({ row: 6, column: 4, group: 4 })
    expect(periodicCell(89)).toMatchObject({ row: 10, column: 3, period: 7 })
    expect(periodicCell(118)).toMatchObject({ row: 7, column: 18 })
  })

  it("gives every element its own cell and nothing else one", () => {
    const cells = new Set(Array.from({ length: 118 }, (_, i) => periodicCell(i + 1)).map((cell) => `${cell!.row}/${cell!.column}`))
    expect(cells.size).toBe(118)
    expect(periodicCell(0)).toBeNull()
    expect(periodicCell(119)).toBeNull()
    expect(periodicCell(1.5)).toBeNull()
  })
})
