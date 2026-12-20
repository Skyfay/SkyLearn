import { createHash } from "node:crypto"
import fs from "node:fs"
import { createRequire } from "node:module"
import path from "node:path"
import { z } from "zod"
import { checkHistory, nextLock, staleDatasets } from "../../src/shared/content/history.ts"
import { JSON_SCHEMAS, lockSchema, renamesSchema, type ContentLock, type Renames } from "../../src/shared/content/schema.ts"
import { validateContent, type Issue, type RawContent, type ValidatedContent } from "../../src/shared/content/validate.ts"
import type { ContentIndex } from "../../src/shared/learning/upload.ts"
import type { MapFile } from "../../src/shared/maps.ts"
import { regionOutline, type RegionOutline } from "../../src/shared/outlines.ts"

// The content build: reads content/, validates it, keeps content-lock.json and the JSON Schemas
// in step, and writes what the app loads (public/content/, public/flags/).
//
//   check   validate everything, fail if the lock or the schemas are out of date (CI)
//   update  validate, then rewrite content-lock.json (versions) and content/schemas/
//   build   check, then write the output (vite runs this on `pnpm dev` and `pnpm build`)

export type Mode = "check" | "update" | "build"

export type RunOptions = {
  /** Repository root. */
  root: string
  mode: Mode
  /** Where `build` writes content/ and flags/; defaults to <root>/public. */
  outDir?: string
  /** A stale lock or stale schemas are errors (default) or only warnings (`pnpm dev`). */
  strict?: boolean
}

export type RunResult = {
  errors: Issue[]
  warnings: Issue[]
  content?: ValidatedContent
  /** What the Worker checks session uploads against (set unless there are errors). */
  index?: ContentIndex
  /** Files written, relative to the root. */
  written: string[]
}

const CONTENT = "content"
const LOCK_FILE = "content-lock.json"
const RENAMES_FILE = "renames.json"
const SCHEMA_DIR = "schemas"
const OUTPUT_FILES = "content/files"
const OUTPUT_FLAGS = "flags"
const OUTPUT_IMAGES = "images"
const OUTPUT_FIGURES = "figures"

const settingsSchema = z.object({ baseLocale: z.string(), locales: z.array(z.string()).min(1) })

function sha256(data: string | Buffer): string {
  return createHash("sha256").update(data).digest("hex")
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`
}

class JsonError extends Error {}

function readJson(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"))
  } catch (cause) {
    throw new JsonError(cause instanceof Error ? cause.message : String(cause))
  }
}

function listJson(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .map((name) => name.slice(0, -".json".length))
    .sort()
}

function listDirs(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort()
}

/** Where flag-icons keeps its 4:3 flags. */
function flagDir(root: string): string {
  const require = createRequire(path.join(root, "package.json"))
  return path.join(path.dirname(require.resolve("flag-icons/package.json")), "flags", "4x3")
}

function imageFile(root: string, source: string, dataset: string, key: string): string {
  if (source === "flag-icons") return path.join(flagDir(root), `${key}.svg`)
  if (source === "content") return path.join(root, CONTENT, "images", dataset, `${key}.svg`)
  throw new Error(`unknown image source ${source}`)
}

/** Reads the content folder into parsed JSON; unreadable files become errors. */
export function readContent(root: string): { raw: RawContent; renames: unknown; lock: unknown; errors: Issue[] } {
  const errors: Issue[] = []
  const dir = path.join(root, CONTENT)
  const read = (relative: string, optional = false): unknown => {
    const file = path.join(dir, relative)
    if (optional && !fs.existsSync(file)) return undefined
    try {
      return readJson(file)
    } catch (cause) {
      errors.push({ file: relative, message: cause instanceof JsonError ? `invalid JSON: ${cause.message}` : "cannot be read" })
      return undefined
    }
  }

  const settings = settingsSchema.parse(readJson(path.join(root, "project.inlang/settings.json")))
  const datasets: RawContent["datasets"] = {}
  for (const id of listDirs(path.join(dir, "datasets"))) {
    const base = `datasets/${id}`
    const i18n: Record<string, unknown> = {}
    for (const locale of listJson(path.join(dir, base, "i18n"))) i18n[locale] = read(`${base}/i18n/${locale}.json`)
    datasets[id] = {
      dataset: read(`${base}/dataset.json`),
      items: read(`${base}/items.json`),
      i18n,
      similar: read(`${base}/similar.json`, true),
    }
  }
  const packs: RawContent["packs"] = {}
  for (const id of listJson(path.join(dir, "packs"))) packs[id] = read(`packs/${id}.json`)
  const maps: NonNullable<RawContent["maps"]> = {}
  for (const id of listJson(path.join(dir, "maps"))) maps[id] = read(`maps/${id}.json`)

  return {
    raw: { locales: settings.locales, baseLocale: settings.baseLocale, datasets, packs, maps },
    renames: read(RENAMES_FILE, true),
    lock: read(LOCK_FILE, true),
    errors,
  }
}

/** Fingerprint of a dataset's data; a change raises its version. */
export function datasetHashes(content: ValidatedContent): Record<string, string> {
  return Object.fromEntries(
    Object.entries(content.datasets).map(([id, data]) => [
      id,
      sha256(JSON.stringify([data.dataset, data.items, data.i18n, data.similar ?? null])).slice(0, 16),
    ]),
  )
}

/** The JSON Schema files under content/schemas/, by file name. */
export function jsonSchemaFiles(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(JSON_SCHEMAS).map(([name, schema]) => [`${name}.schema.json`, json(z.toJSONSchema(schema, { io: "input" }))]),
  )
}

export function runContent(options: RunOptions): RunResult {
  const { root, mode } = options
  const strict = options.strict ?? true
  const written: string[] = []
  const contentDir = path.join(root, CONTENT)

  const read = readContent(root)
  const errors = [...read.errors]
  const warnings: Issue[] = []

  const validation = validateContent(read.raw, {
    hasImage: (source, dataset, key) => fs.existsSync(imageFile(root, source, dataset, key)),
  })
  // A file that could not be read has been reported already.
  const unreadable = new Set(read.errors.map((issue) => issue.file))
  errors.push(...validation.errors.filter((issue) => !unreadable.has(issue.file)))
  warnings.push(...validation.warnings)

  const renames = parseOptional(renamesSchema, read.renames, RENAMES_FILE, errors) as Renames | undefined
  const lock = parseOptional(lockSchema, read.lock, LOCK_FILE, errors) as ContentLock | undefined
  const content = validation.content
  if (!content || errors.length) return { errors, warnings, written }

  errors.push(...checkHistory(content, lock, renames))
  if (errors.length) return { errors, warnings, written }

  const hashes = datasetHashes(content)
  const lockNow = nextLock(content, lock, hashes)
  const schemas = jsonSchemaFiles()

  if (mode === "update") {
    writeIfChanged(path.join(contentDir, LOCK_FILE), json(lockNow), written, root)
    for (const [name, text] of Object.entries(schemas)) writeIfChanged(path.join(contentDir, SCHEMA_DIR, name), text, written, root)
    return { errors, warnings, content, written }
  }

  const outdated: Issue[] = []
  for (const id of staleDatasets(content, lock, hashes)) {
    outdated.push({ file: LOCK_FILE, message: `dataset "${id}" changed; run pnpm content:update and commit the result` })
  }
  for (const [name, text] of Object.entries(schemas)) {
    const file = path.join(contentDir, SCHEMA_DIR, name)
    if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) {
      outdated.push({ file: `${SCHEMA_DIR}/${name}`, message: "is out of date; run pnpm content:update and commit the result" })
    }
  }
  ;(strict ? errors : warnings).push(...outdated)
  if (errors.length || mode === "check") return { errors, warnings, content, written }

  writeOutput(root, options.outDir ?? path.join(root, "public"), read.raw, content, lockNow, written)
  return { errors, warnings, content, index: contentIndex(content, lockNow), written }
}

function parseOptional<T extends z.ZodType>(schema: T, value: unknown, file: string, errors: Issue[]): z.output<T> | undefined {
  if (value === undefined) return undefined
  const result = schema.safeParse(value)
  if (result.success) return result.data
  for (const issue of result.error.issues) errors.push({ file, message: `${issue.path.join(".") || "file"}: ${issue.message}` })
  return undefined
}

function writeIfChanged(file: string, text: string, written: string[], root: string) {
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === text) return
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
  written.push(path.relative(root, file))
}

/**
 * Writes the files the app loads. Everything except index.json carries a hash in its name, so
 * it can be cached for good and an old app never mixes with new content.
 *
 *   content/index.json                      locales, datasets (version, file per locale), packs
 *   content/files/<dataset>.<locale>.<h>.json  items with their text in one language
 *   content/files/<pack>.<h>.json           the item keys of a pack
 *   content/files/map-<id>.<h>.json         a map (TopoJSON with labels and dots)
 *   content/files/outlines.<h>.json         the outline of each map's region, for the topic cards
 *   flags/<key>.<h>.svg                     the flags the datasets use
 *   flags/<dataset>/<key>.<h>.svg           flags from content/images/ (US states), in their own proportions
 *   images/<dataset>/<key>.<h>.svg          coats of arms from content/images/
 *   figures/<dataset>/<key>.<h>.svg         star figures from content/images/ (constellations)
 */
function writeOutput(root: string, outDir: string, raw: RawContent, content: ValidatedContent, lock: ContentLock, written: string[]) {
  const filesDir = path.join(outDir, OUTPUT_FILES)
  const flagsDir = path.join(outDir, OUTPUT_FLAGS)
  const imagesDir = path.join(outDir, OUTPUT_IMAGES)
  const figuresDir = path.join(outDir, OUTPUT_FIGURES)
  fs.rmSync(path.join(outDir, "content"), { recursive: true, force: true })
  fs.rmSync(flagsDir, { recursive: true, force: true })
  fs.rmSync(imagesDir, { recursive: true, force: true })
  fs.rmSync(figuresDir, { recursive: true, force: true })
  fs.mkdirSync(filesDir, { recursive: true })

  const emit = (dir: string, publicDir: string, name: string, ext: string, data: string | Buffer): string => {
    const file = `${name}.${sha256(data).slice(0, 10)}.${ext}`
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, file), data)
    written.push(path.relative(root, path.join(dir, file)))
    return `/${publicDir}/${file}`
  }

  const datasets: Record<string, { version: number; files: Record<string, string> }> = {}
  for (const [id, data] of Object.entries(content.datasets)) {
    const properties = data.dataset.properties
    // Images first: the dataset files point at their hashed names.
    const images: Record<string, Record<string, string>> = {}
    for (const [name, property] of Object.entries(properties)) {
      if (property.type !== "image") continue
      images[name] = {}
      for (const item of data.items) {
        const file = fs.readFileSync(imageFile(root, property.source, id, item.key))
        // Flags of flag-icons keep their place under flags/; other flags (in their own proportions),
        // coats of arms and star figures live per dataset under flags/, images/ and figures/ (keys
        // repeat across datasets). The app tells them apart by the folder.
        images[name][item.key] =
          property.source === "flag-icons"
            ? emit(flagsDir, OUTPUT_FLAGS, item.key, "svg", file)
            : name === "arms"
              ? emit(path.join(imagesDir, id), `${OUTPUT_IMAGES}/${id}`, item.key, "svg", file)
              : name === "figure"
                ? emit(path.join(figuresDir, id), `${OUTPUT_FIGURES}/${id}`, item.key, "svg", file)
                : emit(path.join(flagsDir, id), `${OUTPUT_FLAGS}/${id}`, item.key, "svg", file)
      }
    }

    const files: Record<string, string> = {}
    for (const locale of raw.locales) {
      const text = data.i18n[locale]?.items ?? {}
      const base = data.i18n[raw.baseLocale].items
      const items = data.items.map((item) => {
        const out: Record<string, unknown> = { ...item }
        for (const [name, property] of Object.entries(properties)) {
          if (property.type === "text" && property.localized) {
            const value = text[item.key]?.[name] ?? base[item.key]?.[name]
            if (value !== undefined) out[name] = value
          }
          if (property.type === "image") out[name] = images[name][item.key]
        }
        const entry = text[item.key] ?? {}
        if (entry.aliases) out.aliases = entry.aliases
        const hint = entry.hint ?? base[item.key]?.hint
        if (hint) out.hint = hint
        return out
      })
      const file = { id, version: lock.datasets[id].version, locale, properties, items, similar: data.similar?.groups ?? {} }
      files[locale] = emit(filesDir, OUTPUT_FILES, `${id}.${locale}`, "json", JSON.stringify(file))
    }
    datasets[id] = { version: lock.datasets[id].version, files }
  }

  const packs = content.packs.map((pack) => ({
    id: pack.id,
    dataset: pack.dataset,
    collection: pack.collection,
    group: pack.group,
    title: pack.title,
    ...(pack.shortTitle ? { shortTitle: pack.shortTitle } : {}),
    ...(pack.description ? { description: pack.description } : {}),
    itemCount: pack.items.length,
    ...(pack.timeTrialSize ? { timeTrialSize: pack.timeTrialSize } : {}),
    exercises: pack.exercises.map((exercise) => ({
      ...exercise,
      modules: exercise.modules.map((module) => ({ type: module.type, config: module.config ?? {} })),
    })),
    file: emit(filesDir, OUTPUT_FILES, pack.id, "json", JSON.stringify({ id: pack.id, dataset: pack.dataset, items: pack.items })),
  }))

  const maps: Record<string, string> = {}
  for (const [id, map] of Object.entries(content.maps)) maps[id] = emit(filesDir, OUTPUT_FILES, `map-${id}`, "json", JSON.stringify(map))

  // A region's outline is the land of the items its packs ask for (the map also shows neighbours).
  const outlines: Record<string, RegionOutline> = {}
  for (const [id, map] of Object.entries(content.maps)) {
    // The sky is no region: its packs show a motif, not an outline.
    if ((map as MapFile).sky) continue
    const keys = new Set(content.packs.filter((pack) => pack.group === id).flatMap((pack) => pack.items))
    outlines[id] = regionOutline(map as MapFile, [...keys].filter((key) => key in map.labels))
  }
  const outlinesFile = emit(filesDir, OUTPUT_FILES, "outlines", "json", JSON.stringify(outlines))

  const index = { locales: raw.locales, baseLocale: raw.baseLocale, datasets, packs, maps, outlines: outlinesFile }
  const version = sha256(JSON.stringify(index)).slice(0, 16)
  const indexFile = path.join(outDir, "content", "index.json")
  fs.writeFileSync(indexFile, JSON.stringify({ version, ...index }))
  written.push(path.relative(root, indexFile))
}

/** The item keys, versions and exercises of the content, for the Worker's upload checks. */
export function contentIndex(content: ValidatedContent, lock: ContentLock): ContentIndex {
  return {
    datasets: Object.fromEntries(
      Object.entries(content.datasets).map(([id, data]) => [id, { version: lock.datasets[id].version, items: data.items.map((item) => item.key) }]),
    ),
    packs: Object.fromEntries(
      content.packs.map((pack) => [
        pack.id,
        {
          dataset: pack.dataset,
          items: pack.items,
          ...(pack.timeTrialSize ? { trialSize: pack.timeTrialSize } : {}),
          exercises: pack.exercises.map((exercise) => ({ id: exercise.id, modules: exercise.modules.map((module) => module.type) })),
        },
      ]),
    ),
  }
}

export function formatIssues(issues: Issue[]): string {
  return issues.map((issue) => `  content/${issue.file}: ${issue.message}`).join("\n")
}
