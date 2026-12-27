import { useEffect, useState } from "react"
import type { Difficulty } from "@shared/exercises/registry"
import type { MapState } from "@/lib/learning/use-learning-session"
import { m } from "@/paraglide/messages.js"

/** What the map and the periodic table show of the answers so far, by the rules of the web app. */
export interface BoardProps {
  /** The items that can be asked, everything else is ground. */
  items: readonly string[]
  target: string
  state: MapState
  difficulty: Difficulty
  selected: string | null
  /** The wrong pick, marked for a moment. */
  flash: string | null
  nameOf: (key: string) => string
  onPick: (key: string) => void
  onMoved: () => void
}

export type Mark = "open" | "found" | "late" | "failed" | "wrong" | "revealed" | "selected"

export function markOf(key: string, { state, target, difficulty, selected, flash }: BoardProps): Mark {
  if (state.revealed === key) return "revealed"
  if (flash === key) return "wrong"
  if (selected === key) return "selected"
  const attempt = state.results[key]
  const last = state.ending && key === target
  // The one asked now comes again, so its last result does not count.
  if (attempt === undefined || (key === target && !last) || (difficulty === "hard" && !last)) return "open"
  return attempt === 1 ? "found" : attempt === 0 ? "failed" : "late"
}

/** What a tap can choose now. Easy takes away what was asked already. */
export function pickable({ items, state, target, difficulty }: BoardProps): Set<string> {
  if (state.ending) return new Set()
  if (state.revealed) return new Set([state.revealed])
  return new Set(difficulty === "easy" ? items.filter((key) => key === target || state.results[key] === undefined) : items)
}

const FLASH_MS = 900

/** The wrong pick marked for a moment, and the line that names it or asks for the right one. */
export function useFlash({ pickId, wrong, revealed, ending }: MapState, target: string, difficulty: Difficulty, nameOf: (key: string) => string, wasHere: (named: { name: string }) => string) {
  const [over, setOver] = useState(0)
  useEffect(() => {
    if (!wrong || revealed) return
    const timer = setTimeout(() => setOver(pickId), FLASH_MS)
    return () => clearTimeout(timer)
  }, [pickId, wrong, revealed])
  const hint = revealed
    ? wasHere({ name: nameOf(revealed) })
    : ending
      ? m.map_that_is({ name: nameOf(target) })
      : wrong && difficulty !== "hard"
        ? m.map_that_is({ name: nameOf(wrong) })
        : null
  return { flash: wrong && !revealed && over !== pickId ? wrong : null, hint }
}
