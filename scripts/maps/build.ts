import { createHash } from "node:crypto"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { geoArea, geoAzimuthalEqualArea, geoCentroid, geoContains, geoPath, type GeoProjection } from "d3-geo"
import type { Feature, FeatureCollection, Geometry } from "geojson"
import { feature } from "topojson-client"
import type { GeometryCollection, Topology } from "topojson-specification"
import { buildFigures, buildSkyMap, SKY_SOURCES, type SkyData } from "./sky.ts"
import { MAP_SPECS, MAP_WIDTH, mapFrame, mapProjection, type MapFile, type MapSpec, type SubdivisionSource } from "../../src/shared/maps.ts"

// Builds the maps under content/maps/ from Natural Earth (Admin 0 countries, 1:10m, public
// domain) and, for the maps of one country's subdivisions, from geoBoundaries (see SUBDIVISIONS).
// Run it by hand when a map is added or changed, and commit the result:
//
//   pnpm maps:build            all maps
//   pnpm maps:build europe     one map
//
// The source files are downloaded once into node_modules/.cache and checked against their hash.
// Every shape is named by the dataset's item key (ISO 3166-1 alpha-2, xk for Kosovo; the lower
// case ISO 3166-2 code without the country for cantons and states; the item key for places).

const NE_VERSION = "v5.1.2"
const NE_URL = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_VERSION}/geojson/ne_10m_admin_0_countries.geojson`
const NE_SHA256 = "239eec57ac17f100a11e2536cffc56752c318b50ae765b0918ff7aab4ce8f255"
/** Lakes (1:10m), cut out of the background land of subdivision maps. */
const NE_LAKES_URL = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_VERSION}/geojson/ne_10m_lakes.geojson`
const NE_LAKES_SHA256 = "2d036f53dedec578001c5c30c2959ee7d4eebc1306900fa4367c49929ec8f2d9"

/** Admin 1 units (1:10m): the states of countries without a geoBoundaries source here. */
const NE_ADMIN1_URL = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_VERSION}/geojson/ne_10m_admin_1_states_provinces.geojson`
const NE_ADMIN1_SHA256 = "22d0e3ad85eb3e27f17cabf8ba2d50e554fbc27a87796ff891d958185da62fb5"

/**
 * A unit moved and scaled into the map's frame, the way maps of the United States show Alaska
 * and Hawaii: projected around its own `centre` at `scale` times the map's scale and put down at
 * `at` (both [longitude, latitude]). The app sees the moved shape in degrees like any other.
 */
type Inset = { centre: [number, number]; at: [number, number]; scale: number }

type Subdivisions = {
  /** ISO 3166-1 alpha-2 of the country; units are named by their ISO 3166-2 code without it. */
  iso: string
  /** geoBoundaries gbOpen ADM1 snapshot (pinned by commit), or Natural Earth's Admin 1 units. */
  from: { geoboundaries: string; sha256: string } | "natural-earth"
  source: string
  /** Credit line the app shows, where the data's licence asks for one. */
  attribution?: string
  /** Item keys for codes that are no words (Austria's states are AT-1 to AT-9); else the lower case code. */
  keys?: Record<string, string>
  /** Codes left out (background land), such as a capital district that is no state. */
  skip?: string[]
  insets?: Record<string, Inset>
}

/**
 * The sources of the subdivision maps and the licence of the data behind them; the attribution
 * goes into the map file and the app shows it on the map.
 */
const GB_SNAPSHOT = "https://www.geoboundaries.org/data/snapshots/1c423398df24ddf6e730b116567d2181c9782778d0459c3f3b76ca2f9f12b6bc/gbOpen"
const SUBDIVISIONS: Record<SubdivisionSource, Subdivisions> = {
  switzerland: {
    iso: "CH",
    from: { geoboundaries: `${GB_SNAPSHOT}/CHE/ADM1/geoBoundaries-CHE-ADM1.geojson`, sha256: "c1933d4f011b7b008b573a5aa0a7e32a9c96eb5be7d7a761c78206a02f553887" },
    source: "swisstopo swissBOUNDARIES3D 2022 via geoBoundaries (cantons), Natural Earth v5.1.2 (countries)",
    attribution: "© swisstopo",
  },
  germany: {
    iso: "DE",
    from: { geoboundaries: `${GB_SNAPSHOT}/DEU/ADM1/geoBoundaries-DEU-ADM1.geojson`, sha256: "0457051923e93185e423b1c3290684dc74a2e42f7c3dcf9bf5f88ca2d6c9e0bf" },
    source: "BKG NUTS250 2021 via geoBoundaries (states, dl-de/by-2-0), Natural Earth v5.1.2 (countries)",
    attribution: "© GeoBasis-DE / BKG (2021), dl-de/by-2-0",
  },
  "united-states": {
    iso: "US",
    from: "natural-earth",
    source: `Natural Earth ${NE_VERSION}, Admin 1 states and Admin 0 countries 1:10m (public domain)`,
    skip: ["DC", "PR"],
    insets: {
      ak: { centre: [-152, 63], at: [-124.5, 28.2], scale: 0.36 },
      hi: { centre: [-157.4, 20.6], at: [-117.6, 22.4], scale: 1 },
    },
  },
  austria: {
    iso: "AT",
    from: "natural-earth",
    source: `Natural Earth ${NE_VERSION}, Admin 1 states and Admin 0 countries 1:10m (public domain)`,
    keys: { "1": "b", "2": "k", "3": "noe", "4": "ooe", "5": "s", "6": "st", "7": "t", "8": "v", "9": "w" },
  },
}

const root = path.resolve(import.meta.dirname, "../..")
const require = createRequire(import.meta.url)
const mapshaper = require("mapshaper") as { applyCommands: (commands: string, input: Record<string, string>) => Promise<Record<string, string | Buffer>> }

/**
 * Natural Earth units that belong to another item, the way quiz maps show them: the whole island
 * of Cyprus is Cyprus, Somaliland is Somalia, Åland is Finland, Baikonur is Kazakhstan.
 */
const MERGED: Record<string, string> = { CYN: "cy", CNM: "cy", ESB: "cy", WSB: "cy", SOL: "so", KAB: "kz", ALD: "fi" }

/** Units that are not countries of their own (Clipperton, Coral Sea Islands, ...) stay background. */
const NOT_A_COUNTRY = new Set(["Dependency", "Lease", "Indeterminate"])
/** Except these, which the dataset lists as countries although Natural Earth calls them indeterminate. */
const COUNTRY_ANYWAY = new Set(["PSX"])

/** Shapes smaller than this on the map (MAP_WIDTH wide) get a dot as their target. */
const MARKER_MAX_AREA_PX = 40

type NeProperties = { ADM0_A3: string; ISO_A2_EH: string; TYPE: string; LABEL_X: number; LABEL_Y: number }

/** A source file from the cache, downloaded first if missing, checked against its hash. */
async function download<T>(url: string, name: string, sha256: string): Promise<T> {
  const cache = path.join(root, "node_modules/.cache/skylearn-maps")
  const file = path.join(cache, name)
  if (!fs.existsSync(file)) {
    console.log(`Downloading ${url}`)
    const response = await fetch(url)
    if (!response.ok) throw new Error(`download failed: ${response.status}`)
    fs.mkdirSync(cache, { recursive: true })
    fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()))
  }
  const data = fs.readFileSync(file)
  const hash = createHash("sha256").update(data).digest("hex")
  if (hash !== sha256) throw new Error(`${file}: unexpected sha256 ${hash}; delete it and run again`)
  return JSON.parse(data.toString("utf8")) as T
}

function source(): Promise<FeatureCollection<Geometry, NeProperties>> {
  return download(NE_URL, `ne_10m_admin_0_countries-${NE_VERSION}.geojson`, NE_SHA256)
}

/** The units of one country as features with their ISO 3166-2 code. */
async function subdivisionSource(id: SubdivisionSource): Promise<Feature<Geometry, { iso: string }>[]> {
  const spec = SUBDIVISIONS[id]
  if (spec.from === "natural-earth") {
    const all = await download<FeatureCollection<Geometry, { iso_3166_2: string; adm0_a3: string }>>(NE_ADMIN1_URL, `ne_10m_admin_1_states_provinces-${NE_VERSION}.geojson`, NE_ADMIN1_SHA256)
    return all.features.filter((f) => f.properties.iso_3166_2.startsWith(`${spec.iso}-`)).map((f) => ({ ...f, properties: { iso: f.properties.iso_3166_2 } }))
  }
  const units = await download<FeatureCollection<Geometry, { shapeISO: string }>>(spec.from.geoboundaries, path.basename(spec.from.geoboundaries), spec.from.sha256)
  return units.features.map((f) => ({ ...f, properties: { iso: f.properties.shapeISO } }))
}

/** A geometry moved and scaled as an inset says (see Inset), in degrees. */
function moveInset(geometry: Geometry, inset: Inset, map: GeoProjection): Geometry {
  const own = geoAzimuthalEqualArea()
    .rotate([-inset.centre[0], -inset.centre[1]])
    .scale(map.scale() * inset.scale)
    .translate(map(inset.at)!)
  const move = (p: number[]) => map.invert!(own(p as [number, number])!)!.map((v) => round(v, 5))
  const rings = (polygon: number[][][]) => polygon.map((ring) => ring.map(move))
  if (geometry.type === "Polygon") return { type: "Polygon", coordinates: rings(geometry.coordinates) }
  if (geometry.type === "MultiPolygon") return { type: "MultiPolygon", coordinates: geometry.coordinates.map(rings) }
  throw new Error(`inset: unexpected ${geometry.type}`)
}

type DatasetItem = { key: string; lon?: number; lat?: number }

function datasetItems(id: string): DatasetItem[] {
  return JSON.parse(fs.readFileSync(path.join(root, "content/datasets", id, "items.json"), "utf8")) as DatasetItem[]
}

function itemKeys(): Set<string> {
  return new Set(datasetItems("countries").map((item) => item.key))
}

/** The item key of a Natural Earth unit, or "" for background land. */
function keyOf(properties: NeProperties, keys: Set<string>): string {
  const merged = MERGED[properties.ADM0_A3]
  if (merged) return merged
  const key = properties.ISO_A2_EH.toLowerCase()
  return keys.has(key) && (!NOT_A_COUNTRY.has(properties.TYPE) || COUNTRY_ANYWAY.has(properties.ADM0_A3)) ? key : ""
}

async function buildMap(id: string, spec: MapSpec, world: FeatureCollection<Geometry, NeProperties>, keys: Set<string>): Promise<MapFile> {
  const labels: Record<string, [number, number]> = {}
  const subdivisions = spec.subdivisions ? SUBDIVISIONS[spec.subdivisions] : null
  const input: FeatureCollection = {
    type: "FeatureCollection",
    features: world.features.map((f) => {
      // A map of subdivisions has no countries to tap: all of them are background.
      const key = subdivisions ? "" : keyOf(f.properties, keys)
      // The label point of the main unit (not of a merged part).
      if (key && !MERGED[f.properties.ADM0_A3]) labels[key] = [round(f.properties.LABEL_X, 3), round(f.properties.LABEL_Y, 3)]
      return { type: "Feature", properties: { key: key || "_" }, geometry: f.geometry }
    }),
  }
  const inputs: Record<string, string> = { "input.json": JSON.stringify(input) }
  // Subdivisions lie on top of the countries: the background loses what they cover (borders of
  // two sources never match exactly, so the country stays below them and no gap shows as sea).
  let layers = "-i input.json -dissolve2 key"
  if (spec.subdivisions && subdivisions) {
    const units = await subdivisionSource(spec.subdivisions)
    const prefix = `${subdivisions.iso}-`
    const projection = mapProjection(spec, MAP_WIDTH)
    const features = units.flatMap((f) => {
      if (!f.properties.iso.startsWith(prefix)) throw new Error(`${spec.subdivisions}: unexpected unit ${f.properties.iso}`)
      const code = f.properties.iso.slice(prefix.length)
      if (subdivisions.skip?.includes(code)) return []
      const key = subdivisions.keys ? subdivisions.keys[code] : code.toLowerCase()
      if (!key) throw new Error(`${spec.subdivisions}: no key for ${f.properties.iso}`)
      const inset = subdivisions.insets?.[key]
      return [{ type: "Feature" as const, properties: { key }, geometry: inset ? moveInset(f.geometry, inset, projection) : f.geometry }]
    })
    inputs["units.json"] = JSON.stringify({ type: "FeatureCollection", features })
    inputs["lakes.json"] = JSON.stringify(await download(NE_LAKES_URL, `ne_10m_lakes-${NE_VERSION}.geojson`, NE_LAKES_SHA256))
    // The units leave out the big lakes; the background loses them too, so they show as water.
    layers = [
      "-i input.json name=land",
      "-dissolve2 key",
      "-i lakes.json name=lakes",
      "-erase lakes target=land",
      "-i units.json name=units",
      "-dissolve2 key target=units",
      "-erase units target=land",
      "-merge-layers target=land,units force name=all",
    ].join(" ")
  }
  // Land is cut to the map's frame (plus a margin), so panning never reaches a cut edge. The cut
  // happens in the projected plane (a frame can hold a pole or cross the antimeridian, where a
  // frame drawn in degrees falls apart). The world map shows everything and needs no cut.
  const projection = mapProjection(spec, MAP_WIDTH)
  const frame = mapFrame(spec, MAP_WIDTH)
  const output = await mapshaper.applyCommands(
    [
      layers,
      ...(spec.projection === "equal-earth" ? [] : [`-proj '${laea(spec)}'`, `-clip bbox=${clipBox(projection, frame).join(",")} remove-slivers`, "-proj wgs84"]),
      `-simplify ${spec.simplify} keep-shapes`,
      "-filter-islands min-area=2km2",
      "-filter 'key !== null'",
      "-o output.json format=topojson quantization=100000 id-field=key",
    ].join(" "),
    inputs,
  )
  const topology = JSON.parse(String(output["output.json"])) as Topology<{ [name: string]: GeometryCollection<{ key: string }> }>
  const layer = Object.keys(topology.objects)[0]
  topology.objects = { countries: topology.objects[layer] }
  for (const geometry of topology.objects.countries.geometries) {
    geometry.id = (geometry.properties as { key: string }).key
    delete geometry.properties
  }

  // Dots for shapes too small to hit: measured on the map as the app draws it.
  const shapes = feature(topology, topology.objects.countries) as FeatureCollection
  const pathOf = geoPath(projection)
  const present = new Set<string>()
  const markers: string[] = []
  for (const shape of shapes.features as Feature[]) {
    const key = String(shape.id)
    if (key === "_") continue
    present.add(key)
    // Only a whole small country: a big one cut down to a sliver at the edge gets no dot.
    const at = labels[key] ? projection(labels[key]) : null
    const inside = at && at[0] > 0 && at[0] < frame.width && at[1] > 0 && at[1] < frame.height
    if (inside && pathOf.area(shape) < MARKER_MAX_AREA_PX && geoArea(shape) > 0) markers.push(key)
  }
  // Subdivisions get a label point inside their largest part (geoBoundaries has none).
  for (const shape of shapes.features as Feature[]) {
    const key = String(shape.id)
    if (subdivisions && key !== "_") labels[key] = labelPoint(shape)
  }
  // Places are points in the topology (quantized like the arcs) and always dots.
  for (const dataset of spec.points ?? []) {
    for (const item of datasetItems(dataset)) {
      if (item.lon === undefined || item.lat === undefined) throw new Error(`${dataset}/${item.key}: no lon and lat`)
      const at: [number, number] = [round(item.lon, 4), round(item.lat, 4)]
      topology.objects.countries.geometries.push({ type: "Point", id: item.key, coordinates: quantize(topology, at) } as never)
      labels[item.key] = at
      present.add(item.key)
      markers.push(item.key)
    }
  }
  return {
    id,
    source: subdivisions ? subdivisions.source : `Natural Earth ${NE_VERSION}, Admin 0 countries 1:10m (public domain)`,
    ...(subdivisions?.attribution ? { attribution: subdivisions.attribution } : {}),
    ...(spec.projection ? { projection: spec.projection } : {}),
    rotate: spec.rotate,
    view: spec.view,
    labels: Object.fromEntries([...present].sort().map((key) => [key, labels[key]])),
    markers: markers.sort(),
    topology: topology as unknown as MapFile["topology"],
  }
}

/**
 * A label point well inside a shape's largest polygon: of a grid over it, the point farthest from
 * the outline (a centroid can fall outside, as for Appenzell Ausserrhoden around Innerrhoden).
 */
function labelPoint(shape: Feature): [number, number] {
  const geometry = shape.geometry
  const polygons = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.type === "MultiPolygon" ? geometry.coordinates : []
  let best = polygons[0]
  let bestArea = -1
  for (const polygon of polygons) {
    const area = geoArea({ type: "Polygon", coordinates: polygon })
    if (area > bestArea) [best, bestArea] = [polygon, area]
  }
  const ring = best[0]
  const lons = ring.map((p) => p[0])
  const lats = ring.map((p) => p[1])
  const [west, east, south, north] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)]
  // Distances in degrees of latitude: longitudes shrink with the cosine of the latitude.
  const k = Math.cos((((south + north) / 2) * Math.PI) / 180)
  const polygon = { type: "Polygon" as const, coordinates: best }
  let label: [number, number] = geoCentroid(polygon) as [number, number]
  let farthest = -1
  const steps = 60
  for (let i = 1; i < steps; i++) {
    for (let j = 1; j < steps; j++) {
      const point: [number, number] = [west + ((east - west) * i) / steps, south + ((north - south) * j) / steps]
      if (!geoContains(polygon, point)) continue
      let nearest = Infinity
      for (const part of best) {
        for (let n = 1; n < part.length; n++) nearest = Math.min(nearest, segmentDistance(point, part[n - 1], part[n], k))
      }
      if (nearest > farthest) [label, farthest] = [point, nearest]
    }
  }
  return [round(label[0], 3), round(label[1], 3)]
}

function segmentDistance([px, py]: number[], [ax, ay]: number[], [bx, by]: number[], k: number): number {
  const [x, y, x1, y1, x2, y2] = [px * k, py, ax * k, ay, bx * k, by]
  const dx = x2 - x1
  const dy = y2 - y1
  const length = dx * dx + dy * dy
  const t = length ? Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / length)) : 0
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy))
}

/** A position in a quantized topology's integer grid. */
function quantize(topology: Topology, [lon, lat]: [number, number]): [number, number] {
  const transform = topology.transform
  if (!transform) return [lon, lat]
  return [Math.round((lon - transform.translate[0]) / transform.scale[0]), Math.round((lat - transform.translate[1]) / transform.scale[1])]
}

/** Radius of the sphere the projected cut works on; any value does, as it only scales the plane. */
const SPHERE_RADIUS = 6371008.8

/** The azimuthal map projection as a proj4 string for mapshaper (d3's rotate is minus the centre). */
function laea(spec: MapSpec): string {
  return `+proj=laea +lon_0=${-spec.rotate[0]} +lat_0=${-spec.rotate[1]} +R=${SPHERE_RADIUS}`
}

/** The frame with a margin of 5 % on each side, in mapshaper's projected units (y up). */
function clipBox(projection: GeoProjection, frame: { width: number; height: number }): number[] {
  const k = projection.scale()
  const [tx, ty] = projection.translate()
  const mx = frame.width * 0.05
  const my = frame.height * 0.05
  const x = (px: number) => round(((px - tx) * SPHERE_RADIUS) / k, 0)
  const y = (py: number) => round(((ty - py) * SPHERE_RADIUS) / k, 0)
  return [x(-mx), y(frame.height + my), x(frame.width + mx), y(-my)]
}

function round(value: number, digits: number): number {
  const f = 10 ** digits
  return Math.round(value * f) / f
}

/** The sky map, and the constellation figures of the `constellations` dataset next to it. */
async function buildSky(id: string, spec: MapSpec): Promise<MapFile> {
  const files = await Promise.all(Object.entries(SKY_SOURCES).map(async ([name, file]) => [name, await download(file.url, `d3-celestial-${path.basename(file.url)}`, file.sha256)]))
  const data = Object.fromEntries(files) as SkyData
  const dir = path.join(root, "content/images/constellations")
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(dir, { recursive: true })
  for (const [key, svg] of Object.entries(buildFigures(data))) fs.writeFileSync(path.join(dir, `${key}.svg`), `${svg}\n`)
  return buildSkyMap(id, spec, data)
}

async function main() {
  const only = process.argv.slice(2)
  const world = await source()
  const keys = itemKeys()
  for (const [id, spec] of Object.entries(MAP_SPECS)) {
    if (only.length && !only.includes(id)) continue
    const map = spec.sky ? await buildSky(id, spec) : await buildMap(id, spec, world, keys)
    const file = path.join(root, "content/maps", `${id}.json`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, `${JSON.stringify(map)}\n`)
    console.log(`${path.relative(root, file)}: ${Object.keys(map.labels).length} shapes, ${map.markers.length} dots, ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`)
  }
}

await main()
