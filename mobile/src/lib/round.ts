import type { Href, useRouter } from "expo-router"
import { createStore } from "./store"
import type { Run } from "./summaries"

/** What the session screen plays: too much for the address of a route. */
export const round = createStore<Run[]>([])

export function play(router: ReturnType<typeof useRouter>, runs: Run[]) {
  round.set(runs)
  router.push("/session" as Href)
}
