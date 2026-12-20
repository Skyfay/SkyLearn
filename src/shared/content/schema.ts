import { z } from "zod"

// Zod schemas of the files under content/. They check the shape of each file on its own;
// validate.ts checks what spans files (keys, properties, exercise modules, locales).
// The content build exports them as JSON Schema to content/schemas/ for editor completion.
//
// Imported by the content build under plain Node, so keep imports relative with `.ts`.

/** Dataset, pack, region, tag and collection ids: lower case words joined by "-". */
export const idSchema = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "use lower case words joined by -").max(64)

/**
 * Item keys and exercise ids. Progress hangs on them forever, so they never change
 * (only through content/renames.json). Lower case letters and digits, joined by "-" or "_".
 */
export const keySchema = z.string().regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/, "use lower case letters and digits joined by - or _").max(64)

/** Property names in camelCase, e.g. "name", "capital", "flagAspect". */
export const propertyNameSchema = z.string().regex(/^[a-z][a-zA-Z0-9]*$/, "use camelCase").max(64)

/** Names a property cannot have, because items or translations use them for something else. */
export const RESERVED_PROPERTY_NAMES = ["key", "regions", "tags", "aliases", "hint"] as const

/** A proportion as "height:width", e.g. "2:3" (Romania) or "1:1" (Switzerland). */
export const ratioSchema = z.string().regex(/^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/, 'write it as "height:width", e.g. "2:3"')

const schemaRef = z.string().optional().describe("Path to the JSON Schema of this file, for editors")

const required = z.boolean().default(true).describe("Every item must have a value (in en for localized text)")

export const propertySchema = z.discriminatedUnion("type", [
  z.strictObject({
    type: z.literal("text"),
    localized: z.boolean().default(false).describe("Text lives in i18n/<locale>.json instead of items.json"),
    required,
  }),
  z.strictObject({
    type: z.literal("number"),
    unit: z.string().trim().min(1).max(12).optional().describe('Shown after the value, e.g. "km"'),
    required,
  }),
  z.strictObject({ type: z.literal("ratio"), required }),
  z.strictObject({
    type: z.literal("image"),
    source: z
      .enum(["flag-icons", "content"])
      .describe('Where the image comes from; the item key names the file ("content": content/images/<dataset>/<key>.svg)'),
  }),
  z.strictObject({
    type: z.literal("geo"),
    source: z
      .enum(["natural-earth", "geoboundaries", "wikidata", "d3-celestial"])
      .describe("Where the shapes or points of the generated maps come from; the item key names the shape"),
  }),
])
export type Property = z.output<typeof propertySchema>

export const datasetSchema = z.strictObject({
  $schema: schemaRef,
  id: idSchema,
  regions: z.array(idSchema).optional().describe("Regions items may belong to; packs filter by them"),
  tags: z.array(idSchema).optional().describe("Tags items may carry; packs filter by them"),
  properties: z.record(propertyNameSchema, propertySchema),
})
export type Dataset = z.output<typeof datasetSchema>

/** One entry of items.json: language-neutral values; which fields are allowed comes from dataset.json. */
export const itemSchema = z.looseObject({
  key: keySchema,
  regions: z.array(idSchema).optional(),
  tags: z.array(idSchema).optional(),
})
export type Item = z.output<typeof itemSchema> & Record<string, unknown>

export const itemsSchema = z.array(itemSchema)

/** Text of one item in one language: localized properties, plus aliases and a hint. */
export const itemTextSchema = z
  .object({
    aliases: z
      .record(propertyNameSchema, z.array(z.string().trim().min(1)).min(1))
      .optional()
      .describe("Other accepted answers per property, e.g. { \"name\": [\"Czech Republic\"] }"),
    hint: z.string().trim().min(1).optional(),
  })
  .catchall(z.string().trim().min(1))

export const i18nSchema = z.strictObject({
  $schema: schemaRef,
  items: z.record(keySchema, itemTextSchema),
})
export type I18n = z.output<typeof i18nSchema>

/** Groups of items that look alike for a property; exercises prefer them as distractors. */
export const similarSchema = z.strictObject({
  $schema: schemaRef,
  groups: z.record(propertyNameSchema, z.array(z.array(keySchema).min(2))),
})
export type Similar = z.output<typeof similarSchema>

const localizedText = z.record(z.string(), z.string().trim().min(1)).describe('Per locale, "en" required')

export const exerciseSchema = z.strictObject({
  id: keySchema.describe("Stable forever: progress hangs on dataset + item key + exercise id"),
  prompt: propertyNameSchema.describe("Property shown as the question"),
  answer: propertyNameSchema.describe("Property the learner answers with"),
  modules: z
    .array(
      z.strictObject({
        type: z.string().describe("An exercise module from src/shared/exercises/registry.ts"),
        config: z.record(z.string(), z.unknown()).optional(),
      }),
    )
    .min(1)
    .describe("Ways the exercise can be asked; all of them share the progress"),
})
export type Exercise = z.output<typeof exerciseSchema>

export const packSchema = z.strictObject({
  $schema: schemaRef,
  id: idSchema,
  dataset: idSchema,
  title: localizedText,
  shortTitle: localizedText.optional().describe('Name within its group, e.g. "Flags" for "Flags of Europe"'),
  description: localizedText.optional(),
  collection: idSchema.describe('Groups packs on the start page, e.g. "geography"'),
  group: idSchema.describe('Card within the collection, e.g. "europe"'),
  filter: z
    .strictObject({
      regions: z.array(idSchema).min(1).optional().describe("Items in any of these regions"),
      tags: z.array(idSchema).min(1).optional().describe("Items with any of these tags"),
      include: z.array(keySchema).min(1).optional().describe("Items added whatever the filter says"),
      exclude: z.array(keySchema).min(1).optional().describe("Items left out whatever the filter says"),
    })
    .optional()
    .describe("Without a filter the pack holds every item of the dataset"),
  timeTrialSize: z
    .number()
    .int()
    .min(5)
    .max(500)
    .optional()
    .describe("A time trial asks this many random items instead of all (packs too large to run through)"),
  exercises: z.array(exerciseSchema).min(1),
})
export type Pack = z.output<typeof packSchema>

const renameMap = z.record(keySchema, keySchema).optional()
const removedList = z.array(keySchema).optional()

/**
 * Every item key or exercise id that disappears from a dataset must be listed here, either as
 * a rename (old -> new, progress moves along) or as a removal (progress stays and is hidden).
 * Entries stay in the file for good.
 */
export const renamesSchema = z.strictObject({
  $schema: schemaRef,
  datasets: z.record(
    idSchema,
    z.strictObject({ items: renameMap, exercises: renameMap, removedItems: removedList, removedExercises: removedList }),
  ),
})
export type Renames = z.output<typeof renamesSchema>

/**
 * A map under content/maps/ (generated by scripts/maps/build.ts, see src/shared/maps.ts). Checked
 * loosely: the build writes it, the content check only needs its keys.
 */
const lonLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)])
// A view may run past 180° east to cross the antimeridian, or start at -360° (the sky, centred on -180°).
const viewCorner = z.tuple([z.number().min(-360).max(360), z.number().min(-90).max(90)])
export const mapFileSchema = z.object({
  id: idSchema,
  source: z.string(),
  projection: z.enum(["azimuthal", "equal-earth"]).optional(),
  rotate: z.tuple([z.number(), z.number()]),
  view: z.tuple([viewCorner, viewCorner]),
  labels: z.record(z.string(), lonLat),
  markers: z.array(z.string()),
  attribution: z.string().optional(),
  sky: z.object({ stars: z.array(z.tuple([z.number(), z.number(), z.number()])), lines: z.array(z.array(lonLat)) }).optional(),
  topology: z.looseObject({
    type: z.literal("Topology"),
    arcs: z.array(z.unknown()),
    objects: z.object({ countries: z.looseObject({ type: z.literal("GeometryCollection"), geometries: z.array(z.looseObject({ id: z.string() })) }) }),
  }),
})
export type MapFileData = z.output<typeof mapFileSchema>

/** content/content-lock.json, written by `pnpm content:update`: what the last version contained. */
export const lockSchema = z.strictObject({
  datasets: z.record(
    idSchema,
    z.strictObject({
      version: z.number().int().positive(),
      hash: z.string(),
      items: z.array(keySchema),
      exercises: z.array(keySchema),
    }),
  ),
})
export type ContentLock = z.output<typeof lockSchema>

/** The schemas exported as JSON Schema, by file name under content/schemas/. */
export const JSON_SCHEMAS = {
  dataset: datasetSchema,
  items: itemsSchema,
  i18n: i18nSchema,
  similar: similarSchema,
  pack: packSchema,
  renames: renamesSchema,
} as const
