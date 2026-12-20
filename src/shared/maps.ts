// The maps under content/maps/: how scripts/maps/build.ts cuts them from Natural Earth (countries)
// and geoBoundaries (the cantons and states of one country), and the file format the content
// build checks and the app draws.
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
  /**
   * The subdivisions of one country (cantons, states) as the shapes to tap, named by the lower
   * case ISO 3166-2 code without the country ("zh" for CH-ZH); all countries are background land.
   */
  subdivisions?: SubdivisionSource
  /** Datasets whose items are places (`lon`, `lat` in items.json), drawn as dots named by the item key. */
  points?: string[]
  /**
   * A map of the sky instead of the Earth (scripts/maps/sky.ts): the 88 constellations as shapes,
   * with the stars and stick figures drawn on top. Longitude is minus the right ascension, so the
   * map shows the sky as seen from below, east to the left.
   */
  sky?: true
}

/**
 * Subdivision sources: geoBoundaries ADM1 snapshots or Natural Earth's Admin 1 units of one
 * country, see scripts/maps/build.ts.
 */
export type SubdivisionSource = "switzerland" | "germany" | "united-states" | "austria"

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
  // The 26 cantons (swisstopo via geoBoundaries).
  switzerland: {
    view: [[5.9, 45.8], [10.5, 47.85]],
    rotate: [-8.23, -46.8],
    simplify: "interval=150",
    subdivisions: "switzerland",
  },
  // The 16 states (BKG via geoBoundaries) and the big cities as dots.
  germany: {
    view: [[5.8, 47.2], [15.1, 55.1]],
    rotate: [-10.45, -51.15],
    simplify: "interval=500",
    subdivisions: "germany",
    points: ["german-cities"],
  },
  // The 50 states (Natural Earth); Alaska and Hawaii are moved into the Pacific off California.
  "united-states": {
    view: [[-133, 20.5], [-66.5, 49.5]],
    rotate: [97, -38],
    simplify: "interval=4000",
    subdivisions: "united-states",
  },
  // The whole sky, centred on 12 h right ascension so the edge falls at 0 h like on star charts.
  sky: {
    projection: "equal-earth",
    view: [[-360, -90], [0, 90]],
    rotate: [180, 0],
    simplify: "",
    sky: true,
  },
  // The 9 states (Natural Earth).
  austria: {
    view: [[9.25, 46.3], [17.45, 49.1]],
    rotate: [-13.35, -47.7],
    simplify: "interval=400",
    subdivisions: "austria",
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
  /** Shapes too small to tap and places (points): the app draws a dot at their label point. */
  markers: string[]
  /** Credit line the app shows on the map, where the data's licence asks for one. */
  attribution?: string
  /**
   * Sky maps only: the stars as [longitude, latitude, magnitude], brightest first, and the stick
   * figures as lines of [longitude, latitude] (drawn as great circles). Never tapped.
   */
  sky?: { stars: [number, number, number][]; lines: [number, number][][] }
  topology: {
    type: "Topology"
    transform?: { scale: [number, number]; translate: [number, number] }
    arcs: number[][][]
    objects: { countries: { type: "GeometryCollection"; geometries: { type: string; id?: string; arcs?: unknown; coordinates?: number[] }[] } }
  }
}

/** The item keys a map has shapes for. */
export function mapKeys(map: Pick<MapFile, "labels">): string[] {
  return Object.keys(map.labels)
}

/** Width of the map in its own units (SVG viewBox); the height follows from the view. */
export const MAP_WIDTH = 1000

/** What fitting a map needs to know about it. */
type Fit = Pick<MapSpec, "view" | "rotate" | "projection"> & { sky?: unknown }

/**
 * The corners and edge middles of the view, for fitting the projection. The whole sky reaches
 * from pole to pole, where Equal Earth's corners lie inside the frame: its width is the equator's.
 */
export function viewOutline(map: Pick<MapSpec, "view"> & { sky?: unknown }) {
  const [[west, south], [east, north]] = map.view
  const mid = (west + east) / 2
  const equator = map.sky ? [[west, 0], [east, 0]] : []
  return { type: "MultiPoint" as const, coordinates: [[west, south], [east, south], [west, north], [east, north], [mid, north], [mid, south], ...equator] }
}

/** The projection of a map, fitted to its view at `width`. */
export function mapProjection(map: Fit, width = MAP_WIDTH): GeoProjection {
  const projection = map.projection === "equal-earth" ? geoEqualEarth() : geoAzimuthalEqualArea()
  return projection.rotate(map.rotate).fitWidth(width, viewOutline(map))
}

/** Size of the map at `width`: the bounds of the view as projected. */
export function mapFrame(map: Fit, width = MAP_WIDTH): { width: number; height: number } {
  const [[, y0], [, y1]] = geoPath(mapProjection(map, width)).bounds(viewOutline(map))
  return { width, height: Math.round(y1 - y0) }
}
