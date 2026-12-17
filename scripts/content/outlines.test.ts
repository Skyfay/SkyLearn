import fs from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import type { MapFile } from "../../src/shared/maps.ts"
import { OUTLINE_WIDTH, regionOutline } from "../../src/shared/outlines.ts"

const map = (id: string) => JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "../../content/maps", `${id}.json`), "utf8")) as MapFile

describe("regionOutline", () => {
  it("merges the given countries into one small path in the map's frame", () => {
    const europe = map("europe")
    const outline = regionOutline(europe, ["de", "fr", "it", "es", "pt"])
    expect(outline.width).toBe(OUTLINE_WIDTH)
    expect(outline.height).toBeGreaterThan(0)
    expect(outline.d).toMatch(/^M[\d.]+ [\d.]+L/)
    // Merged: the inner borders are gone, so far fewer rings than countries plus islands.
    expect(outline.d.split("M").length - 1).toBeLessThan(10)
    for (const [, x, y] of outline.d.matchAll(/([\d.]+) ([\d.]+)/g)) {
      expect(Number(x)).toBeLessThanOrEqual(outline.width)
      expect(Number(y)).toBeLessThanOrEqual(outline.height)
    }
  })

  it("takes every country but the background land without keys, and stays small", () => {
    const world = map("world")
    const all = regionOutline(world, [])
    expect(all.d.length).toBeGreaterThan(1000)
    expect(all.d.length).toBeLessThan(40_000)
  })
})
