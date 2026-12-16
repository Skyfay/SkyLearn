import type { ContentLock, Renames } from "./schema.ts"
import { exerciseIds, type Issue, type ValidatedContent } from "./validate.ts"

// Keeps item keys and exercise ids stable across versions. content/content-lock.json records
// what the last version contained; a key or id that disappears since then must be listed in
// content/renames.json as a rename or a removal, otherwise progress would silently go missing.

const RENAMES_FILE = "renames.json"

type Kind = { label: string; renamed: "items" | "exercises"; removed: "removedItems" | "removedExercises" }
const ITEMS: Kind = { label: "item key", renamed: "items", removed: "removedItems" }
const EXERCISES: Kind = { label: "exercise id", renamed: "exercises", removed: "removedExercises" }

function currentKeys(content: ValidatedContent): Record<string, { items: Set<string>; exercises: Set<string> }> {
  const exercises = exerciseIds(content)
  return Object.fromEntries(
    Object.entries(content.datasets).map(([id, data]) => [
      id,
      { items: new Set(data.items.map((item) => item.key)), exercises: new Set(exercises[id] ?? []) },
    ]),
  )
}

/** Follows renames (a -> b, later b -> c) to the key that should exist now. */
function follow(start: string, renames: Record<string, string>): string | null {
  const seen = new Set<string>()
  let key = start
  while (renames[key] !== undefined) {
    if (seen.has(key)) return null
    seen.add(key)
    key = renames[key]
  }
  return key
}

export function checkHistory(content: ValidatedContent, lock: ContentLock | undefined, renames: Renames | undefined): Issue[] {
  const errors: Issue[] = []
  const error = (message: string) => errors.push({ file: RENAMES_FILE, message })
  const current = currentKeys(content)

  for (const [datasetId, entry] of Object.entries(renames?.datasets ?? {})) {
    const now = current[datasetId]
    if (!now) {
      error(`dataset "${datasetId}" does not exist`)
      continue
    }
    for (const kind of [ITEMS, EXERCISES]) {
      const renamed = entry[kind.renamed] ?? {}
      const removed = new Set(entry[kind.removed] ?? [])
      const keys = kind === ITEMS ? now.items : now.exercises
      for (const old of [...Object.keys(renamed), ...removed]) {
        if (keys.has(old)) error(`${datasetId}: ${kind.label} "${old}" is listed as renamed or removed but still exists`)
      }
      for (const old of Object.keys(renamed)) {
        if (removed.has(old)) error(`${datasetId}: ${kind.label} "${old}" is listed as both renamed and removed`)
        const target = follow(old, renamed)
        if (target === null) error(`${datasetId}: the renames of ${kind.label} "${old}" go round in a circle`)
        else if (!keys.has(target) && !removed.has(target)) error(`${datasetId}: ${kind.label} "${old}" is renamed to "${target}", which does not exist`)
      }
    }
  }

  for (const [datasetId, locked] of Object.entries(lock?.datasets ?? {})) {
    const now = current[datasetId]
    if (!now) {
      errors.push({ file: `datasets/${datasetId}`, message: "the dataset is gone; progress hangs on it, so datasets are never removed" })
      continue
    }
    const entry = renames?.datasets[datasetId]
    for (const [kind, keys, lockedKeys] of [
      [ITEMS, now.items, locked.items],
      [EXERCISES, now.exercises, locked.exercises],
    ] as const) {
      for (const key of lockedKeys) {
        if (keys.has(key)) continue
        if (entry?.[kind.renamed]?.[key] !== undefined || entry?.[kind.removed]?.includes(key)) continue
        error(`${datasetId}: ${kind.label} "${key}" disappeared; add it under "${kind.renamed}" (renamed) or "${kind.removed}"`)
      }
    }
  }
  return errors
}

/** Datasets whose lock entry no longer matches the content (run `pnpm content:update`). */
export function staleDatasets(content: ValidatedContent, lock: ContentLock | undefined, hashes: Record<string, string>): string[] {
  const current = currentKeys(content)
  const same = (a: readonly string[], b: Set<string>) => a.length === b.size && a.every((key) => b.has(key))
  return Object.keys(content.datasets)
    .sort()
    .filter((id) => {
      const locked = lock?.datasets[id]
      return !locked || locked.hash !== hashes[id] || !same(locked.items, current[id].items) || !same(locked.exercises, current[id].exercises)
    })
}

/** The lock for the current content: a dataset's version goes up by one whenever its data changed. */
export function nextLock(content: ValidatedContent, lock: ContentLock | undefined, hashes: Record<string, string>): ContentLock {
  const current = currentKeys(content)
  const datasets: ContentLock["datasets"] = {}
  for (const id of Object.keys(content.datasets).sort()) {
    const locked = lock?.datasets[id]
    const version = !locked ? 1 : locked.hash === hashes[id] ? locked.version : locked.version + 1
    datasets[id] = {
      version,
      hash: hashes[id],
      items: [...current[id].items].sort(),
      exercises: [...current[id].exercises].sort(),
    }
  }
  return { datasets }
}
