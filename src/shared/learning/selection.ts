// Which packs make up "Learn today": a pack joins once the learner has started it (any session),
// and the learner's own choice on the pack page overrides that either way. The same rule decides
// the due count of the overview and of the daily reminder.

/** The learner's own choices by pack id: true adds a pack, false leaves it out. */
export type LearnChoices = Readonly<Record<string, boolean>>

export function isSelected(packId: string, started: ReadonlySet<string>, choices: LearnChoices): boolean {
  return Object.hasOwn(choices, packId) ? choices[packId] : started.has(packId)
}

/** The selected packs among `packIds`, in their order. */
export function selectedPacks(packIds: Iterable<string>, started: Iterable<string>, choices: LearnChoices): string[] {
  const begun = new Set(started)
  return [...packIds].filter((id) => isSelected(id, begun, choices))
}

interface PackCards {
  dataset: string
  items: readonly string[]
  exercises: readonly { id: string }[]
}

/**
 * The cards (dataset, exercise, item) that belong to at least one of the given packs, as keys of
 * `cardId()`. Packs may overlap (Europe and the world share the countries dataset), so a card is
 * counted once however many selected packs hold it.
 */
export function packCardIds(packs: Iterable<PackCards>): Set<string> {
  const ids = new Set<string>()
  for (const pack of packs) for (const exercise of pack.exercises) for (const item of pack.items) ids.add(cardId(pack.dataset, exercise.id, item))
  return ids
}

export const cardId = (dataset: string, exerciseId: string, itemKey: string) => `${dataset}\u0000${exerciseId}\u0000${itemKey}`
