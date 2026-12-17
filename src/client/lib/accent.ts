import { useSyncExternalStore } from "react"
import { isAccentId, type AccentId } from "@shared/instance"
import { instance } from "./instance"

// The accent colour of this device: a preset the user picked, or the instance's accent (null).
// public/theme-init.js applies the saved choice before the first paint; lib/appearance.ts also keeps
// it with the account.

const STORAGE_KEY = "skylearn-accent"
const listeners = new Set<() => void>()

function read(): AccentId | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return isAccentId(saved) ? saved : null
  } catch {
    return null
  }
}

let choice: AccentId | null = read()

/** The value of <html data-accent>: the user's preset, else the instance's preset or "custom". */
function attribute(): string {
  if (choice) return choice
  return isAccentId(instance.accent) ? instance.accent : "custom"
}

export const getAccentChoice = () => choice

export function setAccentChoice(next: AccentId | null) {
  choice = next
  try {
    if (next) localStorage.setItem(STORAGE_KEY, next)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage blocked: the choice lasts until reload.
  }
  document.documentElement.dataset.accent = attribute()
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAccentChoice(): AccentId | null {
  return useSyncExternalStore(subscribe, getAccentChoice)
}
