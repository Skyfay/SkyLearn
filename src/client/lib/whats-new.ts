import { queryOptions } from "@tanstack/react-query"
import { apiFetch } from "@/lib/api"

// "What's new" (/api/whats-new): the packs that came out or grew since the learner last closed the
// notice. Stored per account, so closing it on one device closes it on every other.

export interface PackChange {
  pack: string
  /** A pack the learner has never been told about; false: one that has grown since. */
  isNew: boolean
  /** Items the pack gained (all of them for a new pack). */
  added: number
}

export function whatsNewQuery(userId: string) {
  return queryOptions({
    queryKey: ["whats-new", userId],
    queryFn: async () => {
      const result = await apiFetch<{ packs: PackChange[] }>("/api/whats-new")
      if (result.error) throw new Error(result.error.code)
      return result.data.packs
    },
    // Once per page load: a new version reloads the page anyway.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: false,
  })
}

export async function markPacksSeen(packs: string[]): Promise<void> {
  await apiFetch("/api/whats-new/seen", { body: { packs } })
}
