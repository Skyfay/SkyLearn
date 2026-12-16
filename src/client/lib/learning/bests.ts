import { queryOptions, useQuery } from "@tanstack/react-query"
import { apiFetch } from "@/lib/api"

// Personal bests (complete time trials) of the signed-in learner in one pack. Guests have none.

export interface Best {
  exerciseId: string
  format: string
  /** "" for modules without levels. */
  difficulty: string
  scorePercent: number
  timeMs: number
  achievedAt: number
}

export function bestsQuery(packId: string, userId: string | undefined) {
  return queryOptions({
    queryKey: ["progress", "bests", packId, userId ?? "guest"],
    queryFn: async (): Promise<Best[]> => {
      if (!userId) return []
      const { data, error } = await apiFetch<{ bests: Best[] }>(`/api/bests/${encodeURIComponent(packId)}`)
      if (error) throw error
      return data.bests
    },
    staleTime: 30_000,
  })
}

export function useBests(packId: string | undefined, userId: string | undefined) {
  return useQuery({ ...bestsQuery(packId ?? "", userId), enabled: !!packId })
}
