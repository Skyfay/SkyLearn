import { gemTier, type GemTier } from "@shared/awards"
import type { ExerciseModuleType } from "@shared/exercises/registry"
import type { DatasetFile } from "@/lib/content"
import { groupOrder } from "@/components/learn/labels"
import { knownPercent, type LearnerStats, type LevelCounts, type PackSummary } from "./stats"

// A collection (geography, ...) as its overview page shows it: the packs grouped by their group
// (region), each pack as a row per game mode. A game mode is an answer module: a pack row counts
// only the exercises that can be asked that way, so "Type" leaves the map out.

export const GAME_MODES = ["map-tap", "type-in", "multiple-choice"] as const satisfies readonly ExerciseModuleType[]
export type GameMode = (typeof GAME_MODES)[number]

export interface ModeRow {
  pack: PackSummary
  /** Exercises of the pack that this mode can ask, in pack order; empty if none. */
  exerciseIds: string[]
  percent: number
  due: number
  gem: GemTier
}

export interface CollectionGroup {
  id: string
  packs: PackSummary[]
  /** Every item of the group's packs. */
  keys: string[]
  levels: LevelCounts
  cards: number
  percent: number
  due: number
}

/** The row of a pack in one game mode. */
export function modeRow(pack: PackSummary, mode: GameMode, bests: LearnerStats["bests"] | undefined): ModeRow {
  const exerciseIds = pack.pack.exercises.filter((exercise) => exercise.modules.some((module) => module.type === mode)).map((exercise) => exercise.id)
  const exercises = pack.exercises.filter((exercise) => exerciseIds.includes(exercise.id))
  const levels = sumLevels(exercises.map((exercise) => exercise.levels))
  let gem: GemTier = 0
  for (const best of bests ?? []) {
    if (best.packId === pack.pack.id && exerciseIds.includes(best.exerciseId)) gem = Math.max(gem, gemTier(best.scorePercent)) as GemTier
  }
  return {
    pack,
    exerciseIds,
    percent: knownPercent(levels, exercises.length * pack.keys.length),
    due: exercises.reduce((sum, exercise) => sum + exercise.due, 0),
    gem,
  }
}

/** Items of a pack known in the mode's first exercise; null if the mode has none. */
export function knownInMode(row: ModeRow): Set<string> | null {
  const id = row.exerciseIds[0]
  return id ? (row.pack.exercises.find((exercise) => exercise.id === id)?.known ?? new Set()) : null
}

/** The packs of a collection by group, groups in their display order, packs as packRank() orders them. */
export function collectionGroups(packs: PackSummary[], collection: string, datasets: Map<string, DatasetFile>): CollectionGroup[] {
  const own = packs.filter((pack) => pack.pack.collection === collection).sort((a, b) => packRank(a, datasets) - packRank(b, datasets))
  const ids = [...new Set(own.map((pack) => pack.pack.group))].sort((a, b) => groupOrder(a) - groupOrder(b) || a.localeCompare(b))
  return ids.map((id) => {
    const members = own.filter((pack) => pack.pack.group === id)
    const levels = sumLevels(members.map((pack) => pack.levels))
    const cards = members.reduce((sum, pack) => sum + pack.cards, 0)
    return {
      id,
      packs: members,
      keys: [...new Set(members.flatMap((pack) => pack.keys))],
      levels,
      cards,
      percent: knownPercent(levels, cards),
      due: members.reduce((sum, pack) => sum + pack.due, 0),
    }
  })
}

/** By a pack's first exercise: the map first, then a picture, then text only. */
function packRank(pack: PackSummary, datasets: Map<string, DatasetFile>): number {
  const properties = datasets.get(pack.pack.dataset)?.properties ?? {}
  const first = pack.pack.exercises[0]
  const types = [properties[first.prompt]?.type, properties[first.answer]?.type]
  return types.includes("geo") ? 0 : types.includes("image") ? 1 : 2
}

function sumLevels(all: LevelCounts[]): LevelCounts {
  const total: LevelCounts = { new: 0, learning: 0, consolidated: 0, mastered: 0 }
  for (const levels of all) for (const level of Object.keys(total) as (keyof LevelCounts)[]) total[level] += levels[level]
  return total
}
