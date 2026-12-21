// "What's new": which packs a learner has not been told about yet. Pure, so it is tested without
// a database (changes.test.ts).

export interface PackChange {
  pack: string
  /** True for a pack the learner has never been told about; false for one that has grown since. */
  isNew: boolean
  /** Items the pack gained: all of them for a new pack. */
  added: number
}

/**
 * The packs that are new or have more items than when the learner last saw them, in the order of
 * `current`. A pack that lost items is not news; one that lost some and gained as many is missed,
 * which only means an entry less in the list.
 */
export function packChanges(current: Readonly<Record<string, number>>, seen: ReadonlyMap<string, number>): PackChange[] {
  const changes: PackChange[] = []
  for (const [pack, count] of Object.entries(current)) {
    const before = seen.get(pack)
    if (before === undefined) changes.push({ pack, isNew: true, added: count })
    else if (count > before) changes.push({ pack, isNew: false, added: count - before })
  }
  return changes
}
