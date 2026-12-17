import { useSyncExternalStore } from "react"
import { foregroundFor, isAccentId, isHexColour, isUserAccent, type UserAccent } from "@shared/instance"
import { instance } from "./instance"

// The accent colour of this device: a preset or an own colour the user picked, or the instance's
// accent (null). public/theme-init.js applies the saved choice before the first paint;
// lib/appearance.ts also keeps it with the account.

const STORAGE_KEY = "skylearn-accent"
const listeners = new Set<() => void>()

function read(): UserAccent | null {
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    return isUserAccent(saved) ? saved : null
  } catch {
    return null
  }
}

let choice: UserAccent | null = read()

/** Puts the accent on <html>: a preset as data-accent, a hex colour as "custom" with its colours. */
function apply() {
  const accent = choice ?? instance.accent
  const root = document.documentElement
  if (isHexColour(accent)) {
    root.style.setProperty("--accent-custom", accent)
    root.style.setProperty("--accent-custom-foreground", foregroundFor(accent))
  }
  root.dataset.accent = isAccentId(accent) ? accent : "custom"
}

export const getAccentChoice = () => choice

export function setAccentChoice(next: UserAccent | null) {
  choice = next
  try {
    if (next) localStorage.setItem(STORAGE_KEY, next)
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage blocked: the choice lasts until reload.
  }
  apply()
  for (const listener of listeners) listener()
}

const subscribe = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useAccentChoice(): UserAccent | null {
  return useSyncExternalStore(subscribe, getAccentChoice)
}
