// "Learn now": one round over the due cards of every topic the learner is learning. The round is
// played as one session per exercise, one after another, so each keeps its own tasks (a map, a
// board, choices from its pack) and is stored like any other session.

/** Cards of one round. Whoever has more due starts the next round from the summary. */
export const ROUND_SIZE = 20

export interface DueCard {
  key: string
  due: number
}

/**
 * Picks the cards of a round: every group (an exercise of a pack) gets a share by how much it has
 * due, at least one card as long as the round has room, and gives its longest overdue cards first.
 * The groups keep their order; those left out are dropped.
 */
export function planRound<T extends { cards: readonly DueCard[] }>(groups: readonly T[], size = ROUND_SIZE): { group: T; keys: string[] }[] {
  const oldest = (group: T) => Math.min(...group.cards.map((card) => card.due))
  let own = groups.filter((group) => group.cards.length > 0)
  if (own.length > size) {
    const first = new Set([...own].sort((a, b) => oldest(a) - oldest(b)).slice(0, size))
    own = own.filter((group) => first.has(group))
  }
  const total = own.reduce((sum, group) => sum + group.cards.length, 0)
  const wanted = Math.min(size, total)
  const share = (i: number) => (own[i].cards.length * wanted) / total
  const counts = own.map((_, i) => Math.max(1, Math.floor(share(i))))
  // Rounding and the guaranteed single cards leave a few too many or too few.
  for (let sum = counts.reduce((a, b) => a + b, 0); sum !== wanted; ) {
    const step = sum < wanted ? 1 : -1
    let at = -1
    for (let i = 0; i < own.length; i++) {
      if (step > 0 ? counts[i] >= own[i].cards.length : counts[i] <= 1) continue
      if (at < 0 || step * (share(i) - counts[i]) > step * (share(at) - counts[at])) at = i
    }
    counts[at] += step
    sum += step
  }
  return own.map((group, i) => ({
    group,
    keys: [...group.cards]
      .sort((a, b) => a.due - b.due)
      .slice(0, counts[i])
      .map((card) => card.key),
  }))
}
