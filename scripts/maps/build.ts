import { createHash } from "node:crypto"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { geoArea, geoPath, type GeoProjection } from "d3-geo"
import type { Feature, FeatureCollection, Geometry } from "geojson"
import { feature } from "topojson-client"
import type { GeometryCollection, Topology } from "topojson-specification"
import { MAP_SPECS, MAP_WIDTH, mapFrame, mapProjection, type MapFile, type MapSpec } from "../../src/shared/maps.ts"

// Builds the maps under content/maps/ from Natural Earth (Admin 0 countries, 1:10m, public
// domain). Run it by hand when a map is added or changed, and commit the result:
//
//   pnpm maps:build            all maps
//   pnpm maps:build europe     one map
//
// The source file is downloaded once into node_modules/.cache and checked against its hash.
// Every shape is named by the dataset's item key (ISO 3166-1 alpha-2, xk for Kosovo).

const NE_VERSION = "v5.1.2"
const NE_URL = `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/${NE_VERSION}/geojson/ne_10m_admin_0_countries.geojson`
const NE_SHA256 = "239eec57ac17f100a11e2536cffc56752c318b50ae765b0918ff7aab4ce8f255"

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

async function source(): Promise<FeatureCollection<Geometry, NeProperties>> {
  const cache = path.join(root, "node_modules/.cache/skylearn-maps")
  const file = path.join(cache, `ne_10m_admin_0_countries-${NE_VERSION}.geojson`)
  if (!fs.existsSync(file)) {
    console.log(`Downloading ${NE_URL}`)
    const response = await fetch(NE_URL)
    if (!response.ok) throw new Error(`download failed: ${response.status}`)
    fs.mkdirSync(cache, { recursive: true })
    fs.writeFileSync(file, Buffer.from(await response.arrayBuffer()))
  }
  const data = fs.readFileSync(file)
  const hash = createHash("sha256").update(data).digest("hex")
  if (hash !== NE_SHA256) throw new Error(`${file}: unexpected sha256 ${hash}; delete it and run again`)
  return JSON.parse(data.toString("utf8")) as FeatureCollection<Geometry, NeProperties>
}

function itemKeys(): Set<string> {
  const items = JSON.parse(fs.readFileSync(path.join(root, "content/datasets/countries/items.json"), "utf8")) as { key: string }[]
  return new Set(items.map((item) => item.key))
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
  const input: FeatureCollection = {
    type: "FeatureCollection",
    features: world.features.map((f) => {
      const key = keyOf(f.properties, keys)
      // The label point of the main unit (not of a merged part).
      if (key && !MERGED[f.properties.ADM0_A3]) labels[key] = [round(f.properties.LABEL_X, 3), round(f.properties.LABEL_Y, 3)]
      return { type: "Feature", properties: { key: key || "_" }, geometry: f.geometry }
    }),
  }
  // Land is cut to the map's frame (plus a margin), so panning never reaches a cut edge. The cut
  // happens in the projected plane (a frame can hold a pole or cross the antimeridian, where a
  // frame drawn in degrees falls apart). The world map shows everything and needs no cut.
  const projection = mapProjection(spec, MAP_WIDTH)
  const frame = mapFrame(spec, MAP_WIDTH)
  const output = await mapshaper.applyCommands(
    [
      "-i input.json",
      "-dissolve2 key",
      ...(spec.projection === "equal-earth" ? [] : [`-proj '${laea(spec)}'`, `-clip bbox=${clipBox(projection, frame).join(",")} remove-slivers`, "-proj wgs84"]),
      `-simplify ${spec.simplify} keep-shapes`,
      "-filter-islands min-area=2km2",
      "-filter 'key !== null'",
      "-o output.json format=topojson quantization=100000 id-field=key",
    ].join(" "),
    { "input.json": JSON.stringify(input) },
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
  return {
    id,
    source: `Natural Earth ${NE_VERSION}, Admin 0 countries 1:10m (public domain)`,
    ...(spec.projection ? { projection: spec.projection } : {}),
    rotate: spec.rotate,
    view: spec.view,
    labels: Object.fromEntries([...present].sort().map((key) => [key, labels[key]])),
    markers: markers.sort(),
    topology: topology as unknown as MapFile["topology"],
  }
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

async function main() {
  const only = process.argv.slice(2)
  const world = await source()
  const keys = itemKeys()
  for (const [id, spec] of Object.entries(MAP_SPECS)) {
    if (only.length && !only.includes(id)) continue
    const map = await buildMap(id, spec, world, keys)
    const file = path.join(root, "content/maps", `${id}.json`)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, `${JSON.stringify(map)}\n`)
    console.log(`${path.relative(root, file)}: ${Object.keys(map.labels).length} shapes, ${map.markers.length} dots, ${(fs.statSync(file).size / 1024).toFixed(0)} KiB`)
  }
}

await main()
