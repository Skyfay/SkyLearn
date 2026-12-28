import Storage from "expo-sqlite/kv-store"
import { NEW_CARD_CHOICES, type NewCardChoice } from "@shared/learning/plan"
import { packSettingsSchema, type PackSettings } from "@shared/learning/pack-settings"
import { createStore } from "./store"

export interface Settings {
  /** Ids of the pinned packs. */
  pinned: string[]
  /** How the learner wants to be asked, by pack, the same as an account keeps on the web. */
  packs: Record<string, PackSettings>
  /** New cards of a session that a topic starts. */
  newCards: NewCardChoice
}

const KEY = "settings"
const DEFAULTS: Settings = { pinned: [], packs: {}, newCards: 10 }

function load(): Settings {
  try {
    const { pinned = DEFAULTS.pinned, packs = {}, newCards = DEFAULTS.newCards } = JSON.parse(Storage.getItemSync(KEY) ?? "{}") as Partial<Settings>
    return {
      pinned,
      packs: Object.fromEntries(Object.entries(packs).map(([id, entry]) => [id, packSettingsSchema.safeParse(entry).data ?? {}])),
      newCards: NEW_CARD_CHOICES.includes(newCards) ? newCards : DEFAULTS.newCards,
    }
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

export function changePack(id: string, part: PackSettings) {
  const { packs } = settings.get()
  change({ packs: { ...packs, [id]: { ...packs[id], ...part } } })
}

export function togglePin(id: string) {
  const { pinned } = settings.get()
  change({ pinned: pinned.includes(id) ? pinned.filter((other) => other !== id) : [...pinned, id] })
}
