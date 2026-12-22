import type { z } from "zod"
import { EXERCISE_MODULES, isExerciseModuleType, type PropertyType } from "../exercises/registry.ts"
import { periodicCell } from "../periodic-table.ts"
import {
  datasetSchema,
  i18nSchema,
  itemsSchema,
  mapFileSchema,
  packSchema,
  RESERVED_PROPERTY_NAMES,
  ratioSchema,
  similarSchema,
  type Dataset,
  type I18n,
  type Item,
  type MapFileData,
  type Pack,
  type Property,
  type Similar,
} from "./schema.ts"

// Checks the content as a whole: every file against its schema, then everything that spans
// files. Pure (no file system), so the build, the tests and a later self-hosted image share it.

/** Parsed JSON of the content folder, by file. */
export type RawContent = {
  locales: readonly string[]
  baseLocale: string
  /** By folder name under content/datasets/. */
  datasets: Record<string, RawDataset>
  /** By file name under content/packs/, without ".json". */
  packs: Record<string, unknown>
  /** By file name under content/maps/, without ".json". */
  maps?: Record<string, unknown>
}

export type RawDataset = {
  dataset: unknown
  items: unknown
  /** By locale. */
  i18n: Record<string, unknown>
  similar?: unknown
}

export type Issue = { file: string; message: string }

export type ValidatedDataset = {
  dataset: Dataset
  items: Item[]
  i18n: Record<string, I18n>
  similar?: Similar
}

export type ResolvedPack = Pack & { items: string[] }

export type ValidatedContent = {
  datasets: Record<string, ValidatedDataset>
  packs: ResolvedPack[]
  maps: Record<string, MapFileData>
}

export type ValidateOptions = {
  /** Whether an image exists for an item (e.g. a flag in flag-icons); not checked when left out. */
  hasImage?: (source: string, dataset: string, key: string) => boolean
}

export type ValidationResult = {
  errors: Issue[]
  warnings: Issue[]
  /** Only when there are no errors. */
  content?: ValidatedContent
}

/** Property types as exercises see them; ratios are metadata and cannot be asked. */
function askableType(property: Property): PropertyType | null {
  return property.type === "ratio" ? null : property.type
}

/** Whether a property's value is stored in items.json (as opposed to translations or derived from the key). */
function storedInItems(property: Property): boolean {
  return property.type === "number" || property.type === "ratio" || (property.type === "text" && !property.localized)
}

function formatZodError(error: z.ZodError): string[] {
  return error.issues.map((issue) => (issue.path.length ? `${issue.path.join(".")}: ${issue.message}` : issue.message))
}

export function validateContent(raw: RawContent, options: ValidateOptions = {}): ValidationResult {
  const errors: Issue[] = []
  const warnings: Issue[] = []
  const error = (file: string, message: string) => errors.push({ file, message })
  const warn = (file: string, message: string) => warnings.push({ file, message })

  function parse<T extends z.ZodType>(schema: T, value: unknown, file: string): z.output<T> | undefined {
    if (value === undefined) {
      error(file, "is missing")
      return undefined
    }
    const result = schema.safeParse(value)
    if (result.success) return result.data
    for (const message of formatZodError(result.error)) error(file, message)
    return undefined
  }

  if (!raw.locales.includes(raw.baseLocale)) error("project.inlang/settings.json", `base locale ${raw.baseLocale} is not in the locale list`)

  // maps/<id>.json
  const maps: Record<string, MapFileData> = {}
  for (const [name, value] of Object.entries(raw.maps ?? {}).sort(([a], [b]) => a.localeCompare(b))) {
    const file = `maps/${name}.json`
    const map = parse(mapFileSchema, value, file)
    if (!map) continue
    if (map.id !== name) error(file, `id "${map.id}" must match the file name "${name}"`)
    else maps[name] = map
  }

  const datasets: Record<string, ValidatedDataset> = {}

  for (const [folder, files] of Object.entries(raw.datasets).sort(([a], [b]) => a.localeCompare(b))) {
    const base = `datasets/${folder}`
    const dataset = parse(datasetSchema, files.dataset, `${base}/dataset.json`)
    const items = parse(itemsSchema, files.items, `${base}/items.json`) as Item[] | undefined
    if (!dataset || !items) continue
    const before = errors.length

    if (dataset.id !== folder) error(`${base}/dataset.json`, `id "${dataset.id}" must match the folder name "${folder}"`)
    for (const name of Object.keys(dataset.properties)) {
      if ((RESERVED_PROPERTY_NAMES as readonly string[]).includes(name)) error(`${base}/dataset.json`, `property name "${name}" is reserved`)
    }
    const regions = new Set(dataset.regions ?? [])
    const tags = new Set(dataset.tags ?? [])
    const properties = dataset.properties

    // items.json
    const itemsFile = `${base}/items.json`
    const keys = new Set<string>()
    for (const item of items) {
      const where = `item "${item.key}"`
      if (keys.has(item.key)) error(itemsFile, `${where} appears twice`)
      keys.add(item.key)
      for (const region of item.regions ?? []) {
        if (!regions.has(region)) error(itemsFile, `${where}: region "${region}" is not listed in dataset.json`)
      }
      for (const tag of item.tags ?? []) {
        if (!tags.has(tag)) error(itemsFile, `${where}: tag "${tag}" is not listed in dataset.json`)
      }
      for (const [field, value] of Object.entries(item)) {
        if (field === "key" || field === "regions" || field === "tags") continue
        const property = properties[field]
        if (!property) {
          error(itemsFile, `${where}: unknown field "${field}"`)
        } else if (!storedInItems(property)) {
          error(itemsFile, `${where}: "${field}" does not belong in items.json`)
        } else if (property.type === "number" && typeof value !== "number") {
          error(itemsFile, `${where}: "${field}" must be a number`)
        } else if (property.type === "ratio" && !ratioSchema.safeParse(value).success) {
          error(itemsFile, `${where}: "${field}" must be written as "height:width"`)
        } else if (property.type === "text" && (typeof value !== "string" || !value.trim())) {
          error(itemsFile, `${where}: "${field}" must be a non-empty text`)
        }
      }
      for (const [name, property] of Object.entries(properties)) {
        if (storedInItems(property) && "required" in property && property.required && item[name] === undefined) {
          error(itemsFile, `${where}: "${name}" is missing`)
        }
        if (property.type === "image" && options.hasImage && !options.hasImage(property.source, folder, item.key)) {
          error(itemsFile, `${where}: no ${property.source} image for "${item.key}"`)
        }
      }
    }

    // i18n/<locale>.json
    const i18n: Record<string, I18n> = {}
    for (const locale of Object.keys(files.i18n)) {
      if (!raw.locales.includes(locale)) error(`${base}/i18n/${locale}.json`, `"${locale}" is not in the locale list`)
    }
    for (const locale of raw.locales) {
      const file = `${base}/i18n/${locale}.json`
      if (files.i18n[locale] === undefined) {
        if (locale === raw.baseLocale) error(file, "is required: it is the source language")
        else warn(file, "is missing, the app falls back to the source language")
        continue
      }
      const text = parse(i18nSchema, files.i18n[locale], file)
      if (!text) continue
      i18n[locale] = text
      for (const [key, entry] of Object.entries(text.items)) {
        if (!keys.has(key)) {
          error(file, `item "${key}" is not in items.json`)
          continue
        }
        for (const [field, value] of Object.entries(entry)) {
          if (field === "hint") continue
          if (field === "aliases") {
            for (const name of Object.keys(value as Record<string, string[]>)) {
              if (properties[name]?.type !== "text") error(file, `item "${key}": aliases for "${name}", which is not a text property`)
            }
            continue
          }
          const property = properties[field]
          if (property?.type !== "text" || !property.localized) error(file, `item "${key}": "${field}" is not a localized property`)
        }
        // German text uses Swiss spelling.
        if (locale === "de" && JSON.stringify(entry).includes("ß")) error(file, `item "${key}": use "ss" instead of "ß"`)
      }
      for (const [name, property] of Object.entries(properties)) {
        if (property.type !== "text" || !property.localized || !property.required) continue
        for (const key of keys) {
          if (text.items[key]?.[name] !== undefined) continue
          if (locale === raw.baseLocale) error(file, `item "${key}": "${name}" is missing`)
          else warn(file, `item "${key}": "${name}" is not translated`)
        }
      }
    }

    // similar.json
    let similar: Similar | undefined
    if (files.similar !== undefined) {
      const file = `${base}/similar.json`
      similar = parse(similarSchema, files.similar, file)
      for (const [name, groups] of Object.entries(similar?.groups ?? {})) {
        if (!properties[name]) error(file, `"${name}" is not a property of the dataset`)
        for (const group of groups) {
          if (new Set(group).size !== group.length) error(file, `group ${group.join(", ")} lists an item twice`)
          for (const key of group) if (!keys.has(key)) error(file, `item "${key}" is not in items.json`)
        }
      }
    }

    if (errors.length === before) datasets[dataset.id] = { dataset, items, i18n, similar }
  }

  // packs/<id>.json
  const packs: ResolvedPack[] = []
  /** dataset -> exercise id -> where it was first declared, so a shared id means the same exercise. */
  const exerciseOwners = new Map<string, Map<string, { pack: string; prompt: string; answer: string }>>()

  for (const [name, value] of Object.entries(raw.packs).sort(([a], [b]) => a.localeCompare(b))) {
    const file = `packs/${name}.json`
    const pack = parse(packSchema, value, file)
    if (!pack) continue
    const before = errors.length

    if (pack.id !== name) error(file, `id "${pack.id}" must match the file name "${name}"`)
    for (const field of ["title", "description"] as const) {
      const text = pack[field]
      if (!text) continue
      if (text[raw.baseLocale] === undefined) error(file, `${field}: "${raw.baseLocale}" is required`)
      for (const locale of Object.keys(text)) if (!raw.locales.includes(locale)) error(file, `${field}: "${locale}" is not in the locale list`)
      for (const locale of raw.locales) if (text[locale] === undefined && locale !== raw.baseLocale) warn(file, `${field}: "${locale}" is not translated`)
      if (text.de?.includes("ß")) error(file, `${field}: use "ss" instead of "ß"`)
    }

    const data = datasets[pack.dataset]
    if (!data) {
      if (!raw.datasets[pack.dataset]) error(file, `dataset "${pack.dataset}" does not exist`)
      // A dataset with errors has been reported already.
      continue
    }
    const { dataset } = data
    const keys = new Set(data.items.map((item) => item.key))

    const filter = pack.filter
    for (const region of filter?.regions ?? []) {
      if (!dataset.regions?.includes(region)) error(file, `filter: region "${region}" is not listed in the dataset`)
    }
    for (const tag of filter?.tags ?? []) {
      if (!dataset.tags?.includes(tag)) error(file, `filter: tag "${tag}" is not listed in the dataset`)
    }
    for (const key of [...(filter?.include ?? []), ...(filter?.exclude ?? [])]) {
      if (!keys.has(key)) error(file, `filter: item "${key}" is not in the dataset`)
    }
    const items = data.items.filter((item) => matchesFilter(item, filter)).map((item) => item.key)
    if (items.length === 0) error(file, "the filter leaves no items")

    const owners = exerciseOwners.get(pack.dataset) ?? new Map()
    exerciseOwners.set(pack.dataset, owners)
    const ids = new Set<string>()
    for (const exercise of pack.exercises) {
      const where = `exercise "${exercise.id}"`
      if (ids.has(exercise.id)) {
        error(file, `${where} appears twice`)
        continue
      }
      ids.add(exercise.id)

      const prompt = dataset.properties[exercise.prompt]
      const answer = dataset.properties[exercise.answer]
      if (!prompt) error(file, `${where}: prompt "${exercise.prompt}" is not a property of the dataset`)
      if (!answer) error(file, `${where}: answer "${exercise.answer}" is not a property of the dataset`)
      if (exercise.prompt === exercise.answer) error(file, `${where}: prompt and answer are the same property`)

      const types = new Set<string>()
      for (const module of exercise.modules) {
        if (types.has(module.type)) error(file, `${where}: module "${module.type}" appears twice`)
        types.add(module.type)
        if (!isExerciseModuleType(module.type)) {
          error(file, `${where}: unknown module "${module.type}"`)
          continue
        }
        const definition = EXERCISE_MODULES[module.type]
        const config = definition.configSchema.safeParse(module.config ?? {})
        if (!config.success) {
          for (const message of formatZodError(config.error)) error(file, `${where}: ${module.type} config: ${message}`)
        } else if (module.type === "map-tap") {
          // Every item of the pack needs a shape on the map.
          const id = (config.data as { map: string }).map
          const map = maps[id]
          if (!map) {
            if (!raw.maps?.[id]) error(file, `${where}: map "${id}" does not exist in content/maps/`)
          } else {
            const missing = items.filter((key) => !Object.hasOwn(map.labels, key))
            if (missing.length) error(file, `${where}: map "${id}" has no shape for ${missing.join(", ")}`)
          }
        }
        if (config.success && module.type === "table-tap") {
          // Every item needs a cell of its own: an atomic number from 1 to 118, used once.
          const seen = new Map<number, string>()
          for (const key of items) {
            const value = data.items.find((entry) => entry.key === key)?.[exercise.answer]
            if (typeof value !== "number" || !periodicCell(value)) {
              error(file, `${where}: item "${key}" has no place in the table (${exercise.answer} ${String(value)})`)
              continue
            }
            const other = seen.get(value)
            if (other) error(file, `${where}: items "${other}" and "${key}" share the place ${value}`)
            seen.set(value, key)
          }
        }
        if (config.success && module.type === "multiple-choice") {
          // Wrong answers from the item itself: localized text every item of the pack has.
          for (const name of (config.data as { distractors?: string[] }).distractors ?? []) {
            const property = dataset.properties[name]
            if (property?.type !== "text") error(file, `${where}: distractor "${name}" is not a text property of the dataset`)
            else if (name === exercise.answer) error(file, `${where}: distractor "${name}" is the answer`)
            else if (property.required === false) {
              const missing = items.filter((key) => data.i18n[raw.baseLocale]?.items[key]?.[name] === undefined && data.items.find((entry) => entry.key === key)?.[name] === undefined)
              if (missing.length) error(file, `${where}: ${missing.join(", ")} ha${missing.length === 1 ? "s" : "ve"} no "${name}"`)
            }
          }
        }
        if (config.success && module.type === "estimate") {
          // A number to estimate and its tolerance; items without a value are asked another way.
          const { value, tolerance, unit } = config.data as { value: string; tolerance: string; unit?: string }
          for (const [name, type] of [[value, "number"], [tolerance, "number"], [unit, "text"]] as const) {
            if (name !== undefined && dataset.properties[name]?.type !== type) error(file, `${where}: estimate ${name} is not a ${type} property of the dataset`)
          }
          for (const key of items) {
            const item = data.items.find((entry) => entry.key === key)
            if (item?.[value] === undefined) continue
            const t = item[tolerance]
            if (typeof t !== "number" || !(t > 0)) error(file, `${where}: item "${key}" has a value for ${value} but no positive ${tolerance}`)
          }
          if (exercise.modules.length === 1 && items.some((key) => data.items.find((entry) => entry.key === key)?.[value] === undefined)) {
            error(file, `${where}: items without "${value}" need another module than estimate`)
          }
        }
        const promptType = prompt && askableType(prompt)
        const answerType = answer && askableType(answer)
        if (prompt && (!promptType || !(definition.promptTypes as readonly string[]).includes(promptType))) {
          error(file, `${where}: ${module.type} cannot show a property of type ${prompt.type} as the prompt`)
        }
        if (answer && (!answerType || !(definition.answerTypes as readonly string[]).includes(answerType))) {
          error(file, `${where}: ${module.type} cannot take a property of type ${answer.type} as the answer`)
        }
      }

      // Every item of the pack needs a value for both sides.
      for (const name of [exercise.prompt, exercise.answer]) {
        const property = dataset.properties[name]
        if (!property || !("required" in property) || property.required) continue
        const missing = items.filter((key) => {
          const item = data.items.find((entry) => entry.key === key)
          return storedInItems(property) ? item?.[name] === undefined : data.i18n[raw.baseLocale]?.items[key]?.[name] === undefined
        })
        if (missing.length) error(file, `${where}: ${missing.join(", ")} ha${missing.length === 1 ? "s" : "ve"} no "${name}"`)
      }

      // The same id in two packs of a dataset shares progress, so it must ask the same thing.
      const owner = owners.get(exercise.id)
      if (!owner) owners.set(exercise.id, { pack: pack.id, prompt: exercise.prompt, answer: exercise.answer })
      else if (owner.prompt !== exercise.prompt || owner.answer !== exercise.answer) {
        error(file, `${where}: pack "${owner.pack}" uses this id for ${owner.prompt} -> ${owner.answer}, a different direction needs a new id`)
      }
    }

    if (errors.length === before) packs.push({ ...pack, items })
  }

  return errors.length ? { errors, warnings } : { errors, warnings, content: { datasets, packs, maps } }
}

export function matchesFilter(item: Item, filter: Pack["filter"]): boolean {
  if (!filter) return true
  if (filter.exclude?.includes(item.key)) return false
  if (filter.include?.includes(item.key)) return true
  // Only "include" (no regions or tags) means exactly those items.
  if (!filter.regions && !filter.tags) return !filter.include
  const inRegion = !filter.regions || filter.regions.some((region) => item.regions?.includes(region))
  const tagged = !filter.tags || filter.tags.some((tag) => item.tags?.includes(tag))
  return inRegion && tagged
}

/** Exercise ids per dataset, over all packs, sorted. */
export function exerciseIds(content: ValidatedContent): Record<string, string[]> {
  const ids: Record<string, Set<string>> = {}
  for (const pack of content.packs) {
    const set = (ids[pack.dataset] ??= new Set())
    for (const exercise of pack.exercises) set.add(exercise.id)
  }
  return Object.fromEntries(Object.entries(ids).map(([id, set]) => [id, [...set].sort()]))
}
