// Region outlines for the topic cards: the land of a map's countries merged into one shape, in the
// map's own projection, drawn small behind a card as a fine line. The content build computes them
// once (content/files/outlines.<hash>.json), so the app never loads a whole map for a card.
//
// Imported by the content build under plain Node, so keep imports relative with `.ts`.

import { geoPath } from "d3-geo"
import type { MultiPolygon } from "geojson"
import { merge } from "topojson-client"
import type { GeometryCollection, Topology } from "topojson-specification"
import { mapFrame, mapProjection, type MapFile } from "./maps.ts"

export interface RegionOutline {
  /** Size of the outline's frame (the map's frame at OUTLINE_WIDTH). */
  width: number
  height: number
  /** SVG path in that frame. */
  d: string
}

/** Width of an outline's frame; cards draw it at most about 300 px wide. */
export const OUTLINE_WIDTH = 400

/** Islands smaller than this (frame units squared) are left out: they are dust at card size. */
const MIN_AREA = 1.5

/**
 * The merged outline of the shapes of `keys` on a map (every shape but the background land "_"
 * when `keys` is empty), clipped to the map's frame.
 */
export function regionOutline(map: MapFile, keys: readonly string[]): RegionOutline {
  const wanted = new Set(keys)
  const topology = map.topology as unknown as Topology<{ countries: GeometryCollection }>
  const geometries = topology.objects.countries.geometries.filter((geometry) => {
    const id = String(geometry.id)
    // Places (cities) are points: they have no land to outline.
    return id !== "_" && geometry.type !== "Point" && (!wanted.size || wanted.has(id))
  })
  const land = merge(topology, geometries as never) as MultiPolygon
  const projection = mapProjection(map, OUTLINE_WIDTH)
  const frame = mapFrame(map, OUTLINE_WIDTH)
  projection.clipExtent([
    [0, 0],
    [frame.width, frame.height],
  ])
  // Project through a context that collects the rings, then thin them out for card size.
  const rings: [number, number][][] = []
  let ring: [number, number][] = []
  const context = {
    moveTo: (x: number, y: number) => {
      ring = [[x, y]]
      rings.push(ring)
    },
    lineTo: (x: number, y: number) => void ring.push([x, y]),
    closePath: () => {},
    arc: () => {},
  }
  geoPath(projection, context as never)(land)
  const d = rings
    .map((points) => simplify(points, TOLERANCE))
    .filter((points) => points.length > 2 && Math.abs(ringArea(points)) >= MIN_AREA)
    .map((points) => "M" + points.map(([x, y]) => `${round(x)} ${round(y)}`).join("L") + "Z")
    .join("")
  return { width: frame.width, height: frame.height, d }
}

/** How far (frame units) a simplified ring may stray from the original. */
const TOLERANCE = 0.6

const round = (value: number) => Math.round(value * 2) / 2

function ringArea(points: [number, number][]): number {
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i]
    const [x2, y2] = points[(i + 1) % points.length]
    sum += x1 * y2 - x2 * y1
  }
  return sum / 2
}

/** Douglas–Peucker, iterative so long coasts do not overflow the stack. */
function simplify(points: [number, number][], tolerance: number): [number, number][] {
  if (points.length < 4) return points
  const keep = new Uint8Array(points.length)
  keep[0] = keep[points.length - 1] = 1
  const stack: [number, number][] = [[0, points.length - 1]]
  while (stack.length) {
    const [first, last] = stack.pop()!
    const [ax, ay] = points[first]
    const [bx, by] = points[last]
    const dx = bx - ax
    const dy = by - ay
    const length = Math.hypot(dx, dy)
    let index = -1
    let max = tolerance
    for (let i = first + 1; i < last; i++) {
      const [px, py] = points[i]
      const distance = length ? Math.abs(dy * px - dx * py + bx * ay - by * ax) / length : Math.hypot(px - ax, py - ay)
      if (distance > max) {
        max = distance
        index = i
      }
    }
    if (index !== -1) {
      keep[index] = 1
      stack.push([first, index], [index, last])
    }
  }
  return points.filter((_, i) => keep[i])
}
