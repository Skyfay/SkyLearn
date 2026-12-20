import { geoContains } from "d3-geo"
import { describe, expect, it } from "vitest"
import type { MapFile } from "@shared/maps"
import europe from "../../../../content/maps/europe.json?raw"
import germanyRaw from "../../../../content/maps/germany.json?raw"
import switzerlandRaw from "../../../../content/maps/switzerland.json?raw"
import unitedStatesRaw from "../../../../content/maps/united-states.json?raw"
import austriaRaw from "../../../../content/maps/austria.json?raw"
import skyRaw from "../../../../content/maps/sky.json?raw"
import { hitTest, MARKER_HIT_PX, NEAR_PX, prepareMap } from "./geometry"

const file = JSON.parse(europe) as MapFile
const map = prepareMap(file)
const all = new Set(map.shapes.map((shape) => shape.key))
const at = (lonLat: [number, number]) => map.projection(lonLat)!

describe("the Europe map", () => {
  it("has a shape for every country of Europe and dots for the microstates", () => {
    for (const key of ["xk", "va", "sm", "mc", "li", "ad", "mt", "cy", "ru", "is"]) expect(map.byKey.has(key), key).toBe(true)
    expect(file.markers).toEqual(expect.arrayContaining(["va", "sm", "mc", "li", "ad", "mt"]))
  })

  it("finds the country under every label point", () => {
    for (const shape of map.shapes) {
      if (!shape.label || shape.marker) continue
      // Label points of cut-off neighbours outside the frame do not matter.
      if (shape.label[0] < 0 || shape.label[0] > map.width || shape.label[1] < 0 || shape.label[1] > map.height) continue
      expect(hitTest(map, shape.label, 1, all), shape.key).toEqual({ kind: "hit", key: shape.key })
    }
  })
})

describe("hitTest", () => {
  it("prefers a microstate's dot over the country around it", () => {
    expect(hitTest(map, at([12.4534, 41.9029]), 1, all)).toEqual({ kind: "hit", key: "va" })
    expect(hitTest(map, at([12.4578, 43.9424]), 1, all)).toEqual({ kind: "hit", key: "sm" })
    // Rome is a few kilometres from the Vatican: at a high zoom it is Italy.
    const rome = at([12.55, 41.85])
    expect(hitTest(map, rome, 1, all)).toEqual({ kind: "hit", key: "va" })
    expect(hitTest(map, rome, 40, all)).toEqual({ kind: "hit", key: "it" })
  })

  it("ignores a tap inside a country that cannot be chosen", () => {
    const paris = at([2.35, 48.86])
    const withoutFrance = new Set([...all].filter((key) => key !== "fr"))
    expect(hitTest(map, paris, 1, withoutFrance)).toEqual({ kind: "none" })
  })

  it("takes the nearest coast on the sea, and zooms in when two are about as near", () => {
    // Bay of Biscay, near France only.
    const nearFrance = at([-2.6, 46.6])
    expect(hitTest(map, nearFrance, 1, all)).toEqual({ kind: "hit", key: "fr" })
    // Far out in the Atlantic: nothing.
    expect(hitTest(map, at([-20, 45]), 1, all)).toEqual({ kind: "none" })
    // The Strait of Dover between England and France.
    expect(hitTest(map, at([1.45, 51.0]), 1, all)).toEqual({ kind: "zoom" })
  })

  it("keeps its screen distances", () => {
    expect(MARKER_HIT_PX).toBeLessThan(NEAR_PX)
  })
})

describe("the maps of cantons and states", () => {
  const switzerland = prepareMap(JSON.parse(switzerlandRaw) as MapFile)
  const germanyFile = JSON.parse(germanyRaw) as MapFile
  const germany = prepareMap(germanyFile)
  const unitedStates = prepareMap(JSON.parse(unitedStatesRaw) as MapFile)
  const austria = prepareMap(JSON.parse(austriaRaw) as MapFile)

  it("has the cantons and the states, each found under its label point", () => {
    for (const [map, count] of [
      [switzerland, 26],
      [germany, 16],
      [unitedStates, 50],
      [austria, 9],
    ] as const) {
      const regions = map.shapes.filter((shape) => !shape.marker)
      expect(regions).toHaveLength(count)
      const keys = new Set(regions.map((shape) => shape.key))
      for (const shape of regions) expect(hitTest(map, shape.label!, 1, keys), `${map.id} ${shape.key}`).toEqual({ kind: "hit", key: shape.key })
    }
    expect(germanyFile.attribution).toContain("BKG")
  })

  it("moves Alaska and Hawaii into the frame, south-west of the other states", () => {
    const [alaska, hawaii, california, arizona] = ["ak", "hi", "ca", "az"].map((key) => unitedStates.byKey.get(key)!.label!)
    for (const [x, y] of [alaska, hawaii]) {
      expect(x).toBeGreaterThan(0)
      expect(x).toBeLessThan(arizona[0])
      expect(y).toBeGreaterThan(california[1])
    }
  })

  it("draws cities as dots that win over the state around them", () => {
    const cities = germany.shapes.filter((shape) => shape.marker)
    expect(cities.length).toBeGreaterThanOrEqual(79)
    expect(cities.every((shape) => shape.d === "" && shape.label)).toBe(true)
    const munich = germany.byKey.get("muenchen")!
    const pickable = new Set(["muenchen", "by"])
    expect(hitTest(germany, munich.label!, 1, pickable)).toEqual({ kind: "hit", key: "muenchen" })
    // Far from any city, inside Bavaria with only cities to pick: nothing.
    expect(hitTest(germany, germany.projection([12.5, 49.3])!, 1, new Set(["muenchen"]))).toEqual({ kind: "none" })
  })
})

describe("the sky map", () => {
  const sky = prepareMap(JSON.parse(skyRaw) as MapFile)

  it("has the 88 constellations, each found under its label point", () => {
    expect(sky.shapes).toHaveLength(88)
    const keys = new Set(sky.shapes.map((shape) => shape.key))
    for (const shape of sky.shapes) expect(hitTest(sky, shape.label!, 1, keys), shape.key).toEqual({ kind: "hit", key: shape.key })
  })

  it("covers the whole sky without overlaps", () => {
    const keys = new Set(sky.shapes.map((shape) => shape.key))
    for (let lon = -175; lon < 180; lon += 10) {
      for (let lat = -85; lat < 90; lat += 10) {
        const containing = sky.shapes.filter((shape) => geoContains(shape.feature, [lon, lat]))
        expect(containing.length, `${lon} ${lat}`).toBe(1)
        expect(hitTest(sky, sky.projection([lon, lat])!, 1, keys)).toEqual({ kind: "hit", key: containing[0].key })
      }
    }
  })

  it("shows the sky from below: Orion's Betelgeuse east of Rigel is left of it, and draws stars and stick figures", () => {
    // Betelgeuse at 5h 55m, Rigel at 5h 14m: a larger right ascension is further left.
    const betelgeuse = sky.projection([-88.79, 7.41])!
    const rigel = sky.projection([-78.63, -8.2])!
    expect(betelgeuse[0]).toBeLessThan(rigel[0])
    expect(hitTest(sky, betelgeuse, 1, new Set(["ori"]))).toEqual({ kind: "hit", key: "ori" })
    expect(sky.sky?.lines).not.toBe("")
    expect(sky.sky?.stars.length).toBeGreaterThan(3)
  })
})
