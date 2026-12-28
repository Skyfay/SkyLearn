import { answerFor, type PackSettings } from "@shared/learning/pack-settings"
import type { AnswerPreference } from "@shared/learning/plan"
import { isDue, type CardState } from "@shared/learning/fsrs"
import { planRound } from "@shared/learning/round"
import { cardId } from "@shared/learning/selection"
import { MODULES_WITH_DIFFICULTY, type Difficulty } from "@shared/exercises/registry"
import type { PackSummary } from "./stats"

/** One exercise's part of a "Learn now" round. */
export interface RoundRun {
  packId: string
  datasetId: string
  exerciseId: string
  keys: string[]
  cards: Map<string, CardState>
  preference: AnswerPreference
  /** Maps and tables only. */
  difficulty?: Difficulty
}

/**
 * The due cards of the given packs, by pack and exercise, each card once even where packs overlap
 * (the first pack keeps it). `latest` holds the states of cards answered since the packs were
 * loaded, by cardId().
 */
export function dueGroups(packs: readonly PackSummary[], now: number, latest: ReadonlyMap<string, CardState> = new Map()) {
  const seen = new Set<string>()
  return packs.flatMap(({ pack, keys, exercises }) =>
    exercises.map((exercise) => {
      const cards = keys.flatMap((key) => {
        const id = cardId(pack.dataset, exercise.id, key)
        const card = latest.get(id) ?? exercise.cards.get(key)
        if (!card || !isDue(card, now) || seen.has(id)) return []
        seen.add(id)
        return [{ key, due: card.due }]
      })
      return { pack, exercise, cards }
    }),
  )
}

/** The next round over the packs, one run per exercise, asked the way the learner set for each pack. */
export function buildRound(packs: readonly PackSummary[], settingsOf: (packId: string) => PackSettings, now: number, latest?: ReadonlyMap<string, CardState>): RoundRun[] {
  return planRound(dueGroups(packs, now, latest)).map(({ group: { pack, exercise }, keys }) => {
    const modules = pack.exercises.find(({ id }) => id === exercise.id)!.modules.map(({ type }) => type)
    const settings = settingsOf(pack.id)
    const cards = new Map(exercise.cards)
    for (const key of keys) {
      const card = latest?.get(cardId(pack.dataset, exercise.id, key))
      if (card) cards.set(key, card)
    }
    return {
      packId: pack.id,
      datasetId: pack.dataset,
      exerciseId: exercise.id,
      keys,
      cards,
      preference: answerFor(modules, settings.answer),
      ...(modules.some((module) => MODULES_WITH_DIFFICULTY.includes(module)) ? { difficulty: settings.difficulty ?? "normal" } : {}),
    }
  })
}
