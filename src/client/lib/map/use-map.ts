import { useMemo } from "react"
import { queryOptions, useQuery } from "@tanstack/react-query"
import type { MapFile } from "@shared/maps"
import { contentIndexQuery } from "@/lib/content"
import { prepareMap, type PreparedMap } from "./geometry"

function mapFileQuery(path: string) {
  return queryOptions({
    queryKey: ["content", "file", path],
    queryFn: async (): Promise<MapFile> => {
      const response = await fetch(path)
      if (!response.ok) throw new Error(`${path}: ${response.status}`)
      return (await response.json()) as MapFile
    },
    staleTime: Infinity,
  })
}

/** A map from the content, projected and ready to draw; null while loading. */
export function useMap(id: string | undefined): { map: PreparedMap | null; error: boolean } {
  const index = useQuery(contentIndexQuery)
  const path = id ? index.data?.maps?.[id] : undefined
  const file = useQuery({ ...mapFileQuery(path ?? ""), enabled: !!path })
  const map = useMemo(() => (file.data ? prepareMap(file.data) : null), [file.data])
  return { map, error: file.isError || (index.isSuccess && !!id && !path) }
}
