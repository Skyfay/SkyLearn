// The maps under content/maps/: how scripts/maps/build.ts cuts them from Natural Earth, and the
// file format the content build checks and the app draws.
//
// Imported by the content build under plain Node, so keep imports relative with `.ts`.

import { geoAzimuthalEqualArea, geoPath, type GeoProjection } from "d3-geo"

export interface MapSpec {
  /** The area shown at first, [[west, south], [east, north]] in degrees. */
  view: [[number, number], [number, number]]
  /** Rotation of the equal-area azimuthal projection: minus the centre's [longitude, latitude]. */
  rotate: [number, number]
  /** mapshaper's -simplify argument. */
  simplify: string
}

export const MAP_SPECS: Record<string, MapSpec> = {
  // Europe as in the GeoGuessr (Seterra) quiz: Iceland to the Urals' foot, Cyprus included.
  europe: {
    view: [[-24, 34], [46, 71]],
    rotate: [-10, -52],
    simplify: "interval=2500",
  },
}

/** A map file: one TopoJSON object "countries" whose geometries carry the item key as id ("_" is background land). */
export interface MapFile {
  id: string
  source: string
  rotate: [number, number]
  view: [[number, number], [number, number]]
  /** Where each shape's name goes, [longitude, latitude] (Natural Earth's label point). */
  labels: Record<string, [number, number]>
  /** Shapes too small to tap: the app draws a dot at their label point. */
  markers: string[]
  topology: {
    type: "Topology"
    transform?: { scale: [number, number]; translate: [number, number] }
    arcs: number[][][]
    objects: { countries: { type: "GeometryCollection"; geometries: { type: string; id?: string; arcs?: unknown }[] } }
  }
}

/** The item keys a map has shapes for. */
export function mapKeys(map: Pick<MapFile, "labels">): string[] {
  return Object.keys(map.labels)
}

/** Width of the map in its own units (SVG viewBox); the height follows from the view. */
export const MAP_WIDTH = 1000

/** The corners and edge middles of the view, for fitting the projection. */
export function viewOutline(map: Pick<MapSpec, "view">) {
  const [[west, south], [east, north]] = map.view
  const mid = (west + east) / 2
  return { type: "MultiPoint" as const, coordinates: [[west, south], [east, south], [west, north], [east, north], [mid, north], [mid, south]] }
}

/** The equal-area azimuthal projection of a map, fitted to its view at `width`. */
export function mapProjection(map: Pick<MapSpec, "view" | "rotate">, width = MAP_WIDTH): GeoProjection {
  return geoAzimuthalEqualArea().rotate(map.rotate).fitWidth(width, viewOutline(map))
}

/** Size of the map at `width`: the bounds of the view as projected. */
export function mapFrame(map: Pick<MapSpec, "view" | "rotate">, width = MAP_WIDTH): { width: number; height: number } {
  const [[, y0], [, y1]] = geoPath(mapProjection(map, width)).bounds(viewOutline(map))
  return { width, height: Math.round(y1 - y0) }
}
