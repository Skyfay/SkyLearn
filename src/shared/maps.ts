// The maps under content/maps/: how scripts/maps/build.ts cuts them from Natural Earth, and the
// file format the content build checks and the app draws.
//
// Imported by the content build under plain Node, so keep imports relative with `.ts`.

import { geoAzimuthalEqualArea, geoEqualEarth, geoPath, type GeoProjection } from "d3-geo"

/**
 * How a map is projected: equal-area azimuthal for a region, Equal Earth for the whole world
 * (an azimuthal projection cannot show more than a hemisphere without tearing it apart).
 */
export type MapProjectionKind = "azimuthal" | "equal-earth"

export interface MapSpec {
  /** Defaults to "azimuthal". */
  projection?: MapProjectionKind
  /**
   * The area shown at first, [[west, south], [east, north]] in degrees. East may pass 180 for a
   * view across the antimeridian (Oceania: 110 to 190).
   */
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
  // North America with Central America and the Caribbean; Greenland is background land.
  "north-america": {
    view: [[-150, 6], [-55, 72]],
    rotate: [100, -42],
    simplify: "interval=5000",
  },
  "south-america": {
    view: [[-92, -56], [-34, 13]],
    rotate: [62, 21],
    simplify: "interval=4000",
  },
  // Africa with its island states (Cape Verde to Mauritius and the Seychelles).
  africa: {
    view: [[-36, -36], [68, 38]],
    rotate: [-17, 0],
    simplify: "interval=5000",
  },
  // Asia from Turkey to Japan, with Russia (cut at the frame) and the Maldives.
  asia: {
    view: [[30, -11], [148, 54]],
    rotate: [-90, -24],
    simplify: "interval=5000",
  },
  // Oceania across the antimeridian, Palau to Samoa and Tonga.
  oceania: {
    view: [[112, -48], [192, 16]],
    rotate: [-152, 14],
    simplify: "interval=3000",
  },
  // The whole world, centred on 11° E so the antimeridian falls in the Bering Strait.
  world: {
    projection: "equal-earth",
    view: [[-169, -58], [191, 84]],
    rotate: [-11, 0],
    simplify: "interval=8000",
  },
}

/** A map file: one TopoJSON object "countries" whose geometries carry the item key as id ("_" is background land). */
export interface MapFile {
  id: string
  source: string
  /** Absent in maps built before it existed: "azimuthal". */
  projection?: MapProjectionKind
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

/** The projection of a map, fitted to its view at `width`. */
export function mapProjection(map: Pick<MapSpec, "view" | "rotate" | "projection">, width = MAP_WIDTH): GeoProjection {
  const projection = map.projection === "equal-earth" ? geoEqualEarth() : geoAzimuthalEqualArea()
  return projection.rotate(map.rotate).fitWidth(width, viewOutline(map))
}

/** Size of the map at `width`: the bounds of the view as projected. */
export function mapFrame(map: Pick<MapSpec, "view" | "rotate" | "projection">, width = MAP_WIDTH): { width: number; height: number } {
  const [[, y0], [, y1]] = geoPath(mapProjection(map, width)).bounds(viewOutline(map))
  return { width, height: Math.round(y1 - y0) }
}
