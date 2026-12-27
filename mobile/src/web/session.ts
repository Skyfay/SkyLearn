import { queryOptions } from "@tanstack/react-query"

/** The app has no sign-in yet, everyone learns as a guest does on the web. */
export const sessionQuery = queryOptions({
  queryKey: ["session"],
  queryFn: async (): Promise<{ user: { id: string } } | null> => null,
  staleTime: Infinity,
})
