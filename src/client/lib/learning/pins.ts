import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { apiFetch } from "@/lib/api"
import { sessionQuery } from "@/lib/session"

// Packs pinned to the sidebar. Signed in they come from /api/pins and follow the account to every
// device; a guest's pins stay in this browser and move to the account the first time they are read
// after signing in, like the choices for "Learn today" (selection.ts).

const GUEST_KEY = "skylearn.pins.guest"

function readGuestPins(): string[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "[]")
    return Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : []
  } catch {
    return []
  }
}

function writeGuestPins(pins: string[]) {
  try {
    if (pins.length) localStorage.setItem(GUEST_KEY, JSON.stringify(pins))
    else localStorage.removeItem(GUEST_KEY)
  } catch {
    // Storage blocked: the pin lasts until the page reloads.
  }
}

export function pinsQuery(userId: string | undefined) {
  return queryOptions({
    queryKey: ["pins", userId ?? "guest"],
    queryFn: async (): Promise<string[]> => {
      if (!userId) return readGuestPins()
      await adoptGuestPins()
      const { data, error } = await apiFetch<{ pins: string[] }>("/api/pins")
      if (error) throw error
      return data.pins
    },
    staleTime: 60_000,
  })
}

export interface Pins {
  ready: boolean
  /** Pinned pack ids, in the order they were pinned. */
  ids: string[]
  has: (packId: string) => boolean
  setPinned: (packId: string, pinned: boolean) => void
  error: boolean
}

export function usePins(): Pins {
  const queryClient = useQueryClient()
  const { data: session, isPending: sessionPending } = useQuery(sessionQuery)
  const userId = session?.user.id
  const options = pinsQuery(userId)
  const query = useQuery({ ...options, enabled: !sessionPending })
  const mutation = useMutation({
    mutationFn: async ({ packId, pinned }: { packId: string; pinned: boolean }) => {
      if (!userId) {
        const others = readGuestPins().filter((id) => id !== packId)
        writeGuestPins(pinned ? [...others, packId] : others)
        return
      }
      const { error } = await apiFetch(`/api/pins/${encodeURIComponent(packId)}`, { body: { pinned } })
      if (error) throw error
    },
    onMutate: async ({ packId, pinned }) => {
      // A read still on its way would overwrite the change with the state before it.
      await queryClient.cancelQueries({ queryKey: options.queryKey })
      const before = queryClient.getQueryData(options.queryKey)
      queryClient.setQueryData(options.queryKey, (ids = []) => {
        const others = ids.filter((id) => id !== packId)
        return pinned ? [...others, packId] : others
      })
      return { before }
    },
    onError: (_error, _vars, context) => {
      if (context?.before) queryClient.setQueryData(options.queryKey, context.before)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: options.queryKey }),
  })

  const ids = query.data ?? []
  return {
    ready: !!query.data || query.isError,
    ids,
    has: (packId) => ids.includes(packId),
    setPinned: (packId, pinned) => mutation.mutate({ packId, pinned }),
    error: mutation.isError || query.isError,
  }
}

/** Once signed in, before the account's pins are read: the pins made as a guest move to the account. */
async function adoptGuestPins(): Promise<void> {
  const left: string[] = []
  for (const packId of readGuestPins()) {
    const { error } = await apiFetch(`/api/pins/${encodeURIComponent(packId)}`, { body: { pinned: true } })
    // A pack that no longer exists is dropped, and so is one over the limit; anything else is tried again next time.
    if (error && error.status !== 404 && error.status !== 409) left.push(packId)
  }
  writeGuestPins(left)
}
