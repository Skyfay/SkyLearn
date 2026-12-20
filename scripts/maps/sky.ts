import { geoArea, geoAzimuthalEqualArea, geoCentroid, geoContains, geoPath } from "d3-geo"
import type { Feature, FeatureCollection, MultiLineString, Point, Polygon, Position } from "geojson"

// The constellation figures (content/images/constellations/) from d3-celestial's data files,
// called by build.ts. d3-celestial (BSD 3-Clause, © Olaf Frohn)
// converted the IAU constellation boundaries (Davenhall & Leggett 1989, VizieR VI/49), the stars
// (XHIP, VizieR V/137D) and its own version of the IAU stick figures to GeoJSON at J2000.
//
// Its longitude is the right ascension (-180 to 180); the figures use minus that, so the sky shows
// as seen from below, east to the left. Every figure is named by the IAU abbreviation in lower
// case ("uma"); Serpens is one figure of both parts.

const CELESTIAL_COMMIT = "7e720a3de062059d4c5400a379146a601d9010e0"
const CELESTIAL_URL = `https://raw.githubusercontent.com/ofrohn/d3-celestial/${CELESTIAL_COMMIT}/data`
export const SKY_SOURCES = {
  bounds: { url: `${CELESTIAL_URL}/constellations.bounds.json`, sha256: "f2e2687af6b20b24567879f838c21874d412efcc93ecc1966be07e78431cc196" },
  lines: { url: `${CELESTIAL_URL}/constellations.lines.json`, sha256: "294f66bef5d5cf50b1e17f16d2efa1d97a15131612c68dd935adef6e7373e13c" },
  stars: { url: `${CELESTIAL_URL}/stars.6.json`, sha256: "0297b8fa3adfbce1dc26566f61c4abcc1df4f29c6a28729ca06b56d1c6d25602" },
} as const


/** Credit in every figure (d3-celestial's BSD licence, content/maps/d3-celestial.LICENSE). */
const FIGURE_NOTICE = "Data: d3-celestial (c) Olaf Frohn, BSD 3-Clause; IAU boundaries and stick figures, XHIP stars"
/** Stars in a figure down to this magnitude. */
const FIGURE_MAGNITUDE = 5.5
/** Boundary edges are cut into steps of at most this many degrees, so they follow the parallels. */
const STEP = 2

export type SkyData = {
  bounds: FeatureCollection<Polygon>
  lines: FeatureCollection<MultiLineString>
  stars: FeatureCollection<Point, { mag: number }>
}

/** The map key of a d3-celestial id ("UMa", "Ser1" and "Ser2" are both Serpens). */
function keyOf(id: string): string {
  return id.replace(/\d$/, "").toLowerCase()
}

const mirror = ([lon, lat]: Position): [number, number] => [round(-lon, 2), round(lat, 2)]

/**
 * A boundary ring mirrored, with every edge cut into steps of at most STEP degrees (d3 draws an
 * edge as a great circle, a boundary runs along the parallel), wound the way d3 wants it: the
 * smaller side inside.
 */
function ring(points: Position[]): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [mirror(points[i]), mirror(points[i + 1])]
    // Continue across the antimeridian instead of jumping round the sky.
    const dLon = ((b[0] - a[0] + 540) % 360) - 180
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dLon), Math.abs(b[1] - a[1])) / STEP))
    for (let j = 0; j < steps; j++) out.push([round(a[0] + (dLon * j) / steps, 2), round(a[1] + ((b[1] - a[1]) * j) / steps, 2)])
  }
  out.push(out[0])
  if (geoArea({ type: "Polygon", coordinates: [out] }) > 2 * Math.PI) out.reverse()
  return out
}

/** The constellations as polygons in map coordinates, by key. */
function constellations(data: SkyData): Map<string, [number, number][][]> {
  const shapes = new Map<string, [number, number][][]>()
  for (const f of data.bounds.features) {
    const key = keyOf(String(f.id))
    if (f.geometry.coordinates.length !== 1) throw new Error(`${f.id}: holes`)
    shapes.set(key, [...(shapes.get(key) ?? []), ring(f.geometry.coordinates[0])])
  }
  return shapes
}

function polygonOf(rings: [number, number][][]): Polygon | { type: "MultiPolygon"; coordinates: [number, number][][][] } {
  return rings.length === 1 ? { type: "Polygon", coordinates: rings } : { type: "MultiPolygon", coordinates: rings.map((r) => [r]) }
}

/**
 * One SVG per constellation for the `figure` property: its stars, stick figure and boundary in a
 * projection centred on it, on a night-blue card (the same in light and dark mode, like a flag).
 */
export function buildFigures(data: SkyData): Record<string, string> {
  const shapes = constellations(data)
  const lines = new Map<string, Position[][]>()
  for (const f of data.lines.features) lines.set(keyOf(String(f.id)), [...(lines.get(keyOf(String(f.id))) ?? []), ...f.geometry.coordinates])
  const [width, height, pad] = [400, 300, 22]
  const out: Record<string, string> = {}
  for (const [key, rings] of shapes) {
    const geometry = polygonOf(rings)
    const feature: Feature = { type: "Feature", properties: {}, geometry }
    const figure: Feature<MultiLineString> = { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: (lines.get(key) ?? []).map((l) => l.map(mirror)) } }
    // Centred on the stick figure (Serpens' two halves on its middle), fitted to the boundary.
    const centre = geoCentroid(figure.geometry.coordinates.length ? figure : feature)
    const projection = geoAzimuthalEqualArea().rotate([-centre[0], -centre[1]]).fitExtent(
      [
        [pad, pad],
        [width - pad, height - pad],
      ],
      feature,
    )
    const path = geoPath(projection).digits(1)
    const stars = data.stars.features
      .filter((f) => f.properties.mag <= FIGURE_MAGNITUDE && geoContains(feature, mirror(f.geometry.coordinates)))
      .sort((a, b) => b.properties.mag - a.properties.mag)
      .map((f) => {
        const [x, y] = projection(mirror(f.geometry.coordinates))!
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${starRadius(f.properties.mag).toFixed(2)}"/>`
      })
    out[key] = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`,
      // The BSD licence asks for the notice with every copy; the figures travel without the repository.
      `<!-- ${FIGURE_NOTICE} -->`,
      `<rect width="${width}" height="${height}" fill="#0b1230"/>`,
      `<path d="${path(feature)}" fill="none" stroke="#3b4a8a" stroke-width="1.2" stroke-dasharray="4 4"/>`,
      `<path d="${path(figure)}" fill="none" stroke="#8b93f8" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>`,
      `<g fill="#fff">${stars.join("")}</g>`,
      "</svg>",
    ].join("")
  }
  return out
}

/** Brighter stars are bigger: 6.5 px at magnitude 0 down to 1.2 px at 5.5. */
function starRadius(magnitude: number): number {
  return Math.max(1.2, 6.5 - magnitude * 0.96)
}

function round(value: number, digits: number): number {
  const f = 10 ** digits
  return Math.round(value * f) / f
}
