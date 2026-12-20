import { geoContains, geoPath, type GeoProjection } from "d3-geo"
import type { Feature, FeatureCollection, Geometry, Position } from "geojson"
import { feature } from "topojson-client"
import type { GeometryCollection, Topology } from "topojson-specification"
import { mapFrame, mapProjection, type MapFile } from "@shared/maps"

// A map as the app draws it: projected once into map units (MAP_WIDTH wide), zoomed by a
// transform. Hit testing follows the architecture: the tap goes back to degrees
// (projection.invert) and d3's geoContains decides; tiny countries and places (cities, points in
// the map file) are dots; a tap on the sea
// takes the nearest country within a few screen pixels, or zooms in when that is not clear.

export interface MapShape {
  key: string
  feature: Feature<Geometry>
  /** SVG path in map units. */
  d: string
  /** Label point in map units. */
  label: [number, number] | null
  /** Projected outline, for distances. */
  rings: [number, number][][]
  bbox: [[number, number], [number, number]]
  marker: boolean
}

export interface PreparedMap {
  id: string
  width: number
  height: number
  projection: GeoProjection
  shapes: MapShape[]
  byKey: Map<string, MapShape>
  /** Background land ("_"), drawn but never a target. */
  background: string
  /** Credit line for the map data, shown on the map. */
  attribution?: string
  /** Sky maps: the stick figures as one path and the stars as dots by brightness, never tapped. */
  sky?: { lines: string; stars: SkyStars[] }
}

/** Stars of about one brightness: zero-length segments drawn as round dots of `size` screen pixels. */
export interface SkyStars {
  d: string
  size: number
}

/** Brightness classes of the stars on a sky map: up to this magnitude, dot size in screen pixels. */
const STAR_CLASSES: [number, number][] = [
  [1, 5.5],
  [2, 4.2],
  [3, 3.2],
  [4, 2.4],
  [Infinity, 1.6],
]

export function prepareMap(file: MapFile): PreparedMap {
  const projection = mapProjection(file)
  const frame = mapFrame(file)
  // Clip what is drawn to the frame (it never pans further than that).
  projection.clipExtent([
    [-2, -2],
    [frame.width + 2, frame.height + 2],
  ])
  const path = geoPath(projection)
  const topology = file.topology as unknown as Topology<{ countries: GeometryCollection }>
  const collection = feature(topology, topology.objects.countries) as FeatureCollection<Geometry>
  const markers = new Set(file.markers)
  const shapes: MapShape[] = []
  let background = ""
  for (const shape of collection.features) {
    const key = String(shape.id)
    // A place is only a dot: it has no outline of its own.
    const point = shape.geometry.type === "Point"
    const d = point ? "" : (path(shape) ?? "")
    if (key === "_") {
      background = d
      continue
    }
    const label = file.labels[key] ? (projection(file.labels[key]) as [number, number] | null) : null
    const rings = projectRings(shape.geometry, projection)
    shapes.push({ key, feature: shape, d, label, rings, bbox: path.bounds(shape) as MapShape["bbox"], marker: point || markers.has(key) })
  }
  return {
    id: file.id,
    width: frame.width,
    height: frame.height,
    projection,
    shapes,
    byKey: new Map(shapes.map((s) => [s.key, s])),
    background,
    ...(file.attribution ? { attribution: file.attribution } : {}),
    ...(file.sky ? { sky: prepareSky(file.sky, projection, path) } : {}),
  }
}

function prepareSky(sky: NonNullable<MapFile["sky"]>, projection: GeoProjection, path: ReturnType<typeof geoPath>): NonNullable<PreparedMap["sky"]> {
  const lines = path({ type: "MultiLineString", coordinates: sky.lines }) ?? ""
  const parts = STAR_CLASSES.map(() => [] as string[])
  for (const [lon, lat, magnitude] of sky.stars) {
    const at = projection([lon, lat])
    if (!at) continue
    parts[STAR_CLASSES.findIndex(([limit]) => magnitude <= limit)].push(`M${at[0].toFixed(1)} ${at[1].toFixed(1)}h0`)
  }
  return { lines, stars: STAR_CLASSES.map(([, size], i) => ({ d: parts[i].join(""), size })).filter((stars) => stars.d) }
}

function projectRings(geometry: Geometry, projection: GeoProjection): [number, number][][] {
  const polygons: Position[][][] = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : []
  const rings: [number, number][][] = []
  for (const polygon of polygons) {
    for (const ring of polygon) {
      const points = ring.map((p) => projection(p as [number, number])).filter((p): p is [number, number] => !!p)
      if (points.length > 1) rings.push(points)
    }
  }
  return rings
}

/** Screen distance within which a dot counts as tapped. */
export const MARKER_HIT_PX = 14
/** A tap on the sea takes a country whose coast is at most this far away on screen. */
export const NEAR_PX = 22

export type HitResult = { kind: "hit"; key: string } | { kind: "zoom" } | { kind: "none" }

/**
 * Which country a tap means. `point` is in map units, `scale` the screen pixels per map unit at
 * the current zoom, `pickable` the countries that can be chosen right now.
 */
export function hitTest(map: PreparedMap, point: [number, number], scale: number, pickable: ReadonlySet<string>): HitResult {
  // 1. Dots of tiny countries go first: they sit inside or next to their neighbours.
  let nearestMarker: { key: string; d: number } | null = null
  for (const shape of map.shapes) {
    if (!shape.marker || !shape.label || !pickable.has(shape.key)) continue
    const d = Math.hypot(shape.label[0] - point[0], shape.label[1] - point[1]) * scale
    if (d <= MARKER_HIT_PX && (!nearestMarker || d < nearestMarker.d)) nearestMarker = { key: shape.key, d }
  }
  if (nearestMarker) return { kind: "hit", key: nearestMarker.key }

  // 2. Inside a country. Inside one that cannot be chosen means nothing.
  const lonLat = map.projection.invert?.(point)
  if (lonLat) {
    for (const shape of map.shapes) {
      if (!inBox(shape.bbox, point, 0)) continue
      if (geoContains(shape.feature, lonLat)) return pickable.has(shape.key) ? { kind: "hit", key: shape.key } : { kind: "none" }
    }
  }

  // 3. On the sea: the nearest coast within NEAR_PX, unless two are about as near.
  const margin = NEAR_PX / scale
  const near: { key: string; d: number }[] = []
  for (const shape of map.shapes) {
    if (!pickable.has(shape.key) || !inBox(shape.bbox, point, margin)) continue
    const d = distanceToRings(shape.rings, point) * scale
    if (d <= NEAR_PX) near.push({ key: shape.key, d })
  }
  if (!near.length) return { kind: "none" }
  near.sort((a, b) => a.d - b.d)
  if (near.length === 1 || near[0].d * 2 <= near[1].d) return { kind: "hit", key: near[0].key }
  return { kind: "zoom" }
}

function inBox(box: MapShape["bbox"], [x, y]: [number, number], margin: number): boolean {
  return x >= box[0][0] - margin && x <= box[1][0] + margin && y >= box[0][1] - margin && y <= box[1][1] + margin
}

function distanceToRings(rings: [number, number][][], [px, py]: [number, number]): number {
  let best = Infinity
  for (const ring of rings) {
    for (let i = 1; i < ring.length; i++) {
      const [ax, ay] = ring[i - 1]
      const [bx, by] = ring[i]
      const dx = bx - ax
      const dy = by - ay
      const length = dx * dx + dy * dy
      const t = length ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / length)) : 0
      best = Math.min(best, Math.hypot(px - (ax + t * dx), py - (ay + t * dy)))
    }
  }
  return best
}
