import Storage from "expo-sqlite/kv-store"
import type { Difficulty } from "@shared/exercises/registry"
import { createStore } from "./store"

export interface Settings {
  /** Ids of the pinned packs. */
  pinned: string[]
  /** For the map and the periodic table. */
  difficulty: Difficulty
}

const KEY = "settings"
const DEFAULTS: Settings = { pinned: [], difficulty: "normal" }

function load(): Settings {
  try {
    return { ...DEFAULTS, ...(JSON.parse(Storage.getItemSync(KEY) ?? "{}") as Partial<Settings>) }
  } catch {
    return DEFAULTS
  }
}

export const settings = createStore(load())

export function change(part: Partial<Settings>) {
  const next = { ...settings.get(), ...part }
  Storage.setItemSync(KEY, JSON.stringify(next))
  settings.set(next)
}

export function togglePin(id: string) {
  const { pinned } = settings.get()
  change({ pinned: pinned.includes(id) ? pinned.filter((other) => other !== id) : [...pinned, id] })
}
