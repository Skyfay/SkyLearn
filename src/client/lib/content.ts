import { queryOptions, useQuery } from "@tanstack/react-query"
import type { ExerciseModuleType } from "@shared/exercises/registry"
import type { RegionOutline } from "@shared/outlines"
import { getLocale } from "@/paraglide/runtime.js"

// The learning content as the content build writes it to public/content/ (see content/README.md).
// index.json is small and changes with every content version; the hashed files never change.

export interface ContentExercise {
  id: string
  prompt: string
  answer: string
  modules: { type: ExerciseModuleType; config: Record<string, unknown> }[]
}

export interface ContentPack {
  id: string
  dataset: string
  collection: string
  group: string
  title: Record<string, string>
  /** Name within its group ("Flags"); fall back to the title. */
  shortTitle?: Record<string, string>
  description?: Record<string, string>
  itemCount: number
  /** A time trial asks this many random items instead of all. */
  timeTrialSize?: number
  exercises: ContentExercise[]
  file: string
}

export interface ContentIndexFile {
  version: string
  locales: string[]
  baseLocale: string
  datasets: Record<string, { version: number; files: Record<string, string> }>
  packs: ContentPack[]
  /** Map files by map id. */
  maps?: Record<string, string>
  /** The region outlines of the maps (one file), for the topic cards. */
  outlines?: string
}

export interface DatasetItem {
  key: string
  regions?: string[]
  tags?: string[]
  aliases?: Record<string, string[]>
  hint?: string
  [property: string]: unknown
}

export interface DatasetFile {
  id: string
  version: number
  locale: string
  properties: Record<string, { type: string; /** number: shown after the value, e.g. "km". */ unit?: string }>
  items: DatasetItem[]
  similar: Record<string, string[][]>
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`${path}: ${response.status}`)
  return (await response.json()) as T
}

export const contentIndexQuery = queryOptions({
  queryKey: ["content", "index"],
  queryFn: () => getJson<ContentIndexFile>("/content/index.json"),
  staleTime: 10 * 60_000,
})

export function packFileQuery(path: string) {
  return queryOptions({
    queryKey: ["content", "file", path],
    queryFn: () => getJson<{ id: string; dataset: string; items: string[] }>(path),
    staleTime: Infinity,
  })
}

export function datasetFileQuery(path: string) {
  return queryOptions({
    queryKey: ["content", "file", path],
    queryFn: () => getJson<DatasetFile>(path),
    staleTime: Infinity,
  })
}

/** The region outlines by map id (a map id is also the group id of its packs). */
export function useOutlines(): Record<string, RegionOutline> | undefined {
  const { data: index } = useQuery(contentIndexQuery)
  const path = index?.outlines
  const { data } = useQuery({
    queryKey: ["content", "file", path],
    queryFn: () => getJson<Record<string, RegionOutline>>(path!),
    staleTime: Infinity,
    enabled: !!path,
  })
  return data
}

/** Text in the current language, falling back to English. */
export function localized(text: Record<string, string> | undefined): string {
  if (!text) return ""
  return text[getLocale()] ?? text.en ?? Object.values(text)[0] ?? ""
}

export interface LoadedPack {
  index: ContentIndexFile
  pack: ContentPack
  /** Item keys of the pack, in pack order. */
  keys: string[]
  dataset: DatasetFile
  items: Map<string, DatasetItem>
}

/** A pack with its items in the current language; null while loading or if it does not exist. */
export function usePack(packId: string): { data: LoadedPack | null; isLoading: boolean; notFound: boolean } {
  const index = useQuery(contentIndexQuery)
  const pack = index.data?.packs.find((p) => p.id === packId)
  const datasetPath = pack ? (index.data!.datasets[pack.dataset].files[getLocale()] ?? index.data!.datasets[pack.dataset].files.en) : undefined
  const packFile = useQuery({ ...packFileQuery(pack?.file ?? ""), enabled: !!pack })
  const dataset = useQuery({ ...datasetFileQuery(datasetPath ?? ""), enabled: !!datasetPath })
  const notFound = index.isSuccess && !pack
  if (!index.data || !pack || !packFile.data || !dataset.data) return { data: null, isLoading: !notFound && !index.isError, notFound }
  return {
    data: { index: index.data, pack, keys: packFile.data.items, dataset: dataset.data, items: new Map(dataset.data.items.map((item) => [item.key, item])) },
    isLoading: false,
    notFound: false,
  }
}

/** The text of an item property, e.g. the country name. */
export function itemText(item: DatasetItem | undefined, property: string): string {
  const value = item?.[property]
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : ""
}

/**
 * The picture of a dataset's items ("flag" for countries, "arms" for cantons and states): the
 * first image property, shown next to an item's name. Undefined if the items have none.
 */
export function pictureProperty(dataset: Pick<DatasetFile, "properties"> | undefined): string | undefined {
  return Object.entries(dataset?.properties ?? {}).find(([, property]) => property.type === "image")?.[0]
}

/**
 * The official proportions of an item's picture as "height:width" (a flag's "2:3"): the first
 * ratio property. Empty if the dataset has none. The pictures themselves are always shown at 4:3.
 */
export function itemAspect(dataset: Pick<DatasetFile, "properties"> | undefined, item: DatasetItem | undefined): string {
  const property = Object.entries(dataset?.properties ?? {}).find(([, p]) => p.type === "ratio")?.[0]
  return property ? itemText(item, property) : ""
}

/** A number property of an item (NaN if it has none). */
export function itemNumber(item: DatasetItem | undefined, property: string): number {
  const value = item?.[property]
  return typeof value === "number" ? value : Number.NaN
}

/** A number property as the learner reads it: grouped digits in the current language, plus its unit. */
export function formatNumber(value: number, unit?: string): string {
  if (Number.isNaN(value)) return ""
  const text = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 }).format(value)
  return unit ? `${text} ${unit}` : text
}
