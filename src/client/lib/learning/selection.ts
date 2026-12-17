import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { isSelected, type LearnChoices } from "@shared/learning/selection"
import { apiFetch } from "@/lib/api"
import { sessionQuery } from "@/lib/session"
import { guestSessions } from "./guest-sessions"
import { outboxEntries } from "./outbox"

// "Learn today" holds the packs the learner has started, plus or minus their own choices
// (src/shared/learning/selection.ts). Signed in, both come from /api/learn-today; a guest's
// choices stay in this browser and move to the account the first time it is read after signing in.

interface LearnTodayResponse {
  started: string[]
  /** When the last session of each started pack finished (ms). */
  last?: Record<string, number>
  choices: Record<string, boolean>
}

const GUEST_KEY = "skylearn.learn-today.guest"

function readGuestChoices(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(GUEST_KEY)
    const value: unknown = raw ? JSON.parse(raw) : {}
    if (!value || typeof value !== "object" || Array.isArray(value)) return {}
    return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, boolean] => typeof entry[1] === "boolean"))
  } catch {
    return {}
  }
}

function writeGuestChoices(choices: Record<string, boolean>) {
  try {
    if (Object.keys(choices).length) localStorage.setItem(GUEST_KEY, JSON.stringify(choices))
    else localStorage.removeItem(GUEST_KEY)
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
  }
}

export function learnTodayQuery(userId: string | undefined) {
  return queryOptions({
    // Under "progress", so it is fetched again once a session has been stored.
    queryKey: ["progress", "learn-today", userId ?? "guest"],
    queryFn: async (): Promise<LearnTodayResponse> => {
      if (!userId) return { started: [], last: {}, choices: readGuestChoices() }
      await adoptGuestChoices()
      const { data, error } = await apiFetch<LearnTodayResponse>("/api/learn-today")
      if (error) throw error
      return data
    },
    staleTime: 30_000,
  })
}

export interface LearnToday {
  ready: boolean
  /** Whether a pack belongs to "Learn today". */
  has: (packId: string) => boolean
  /** Whether the pack is in it only because the learner has started it. */
  byStart: (packId: string) => boolean
  /** Whether the learner has started the pack (any session), whether or not it is in "Learn today". */
  started: (packId: string) => boolean
  /** When the learner last finished a session of the pack (ms), 0 if never. */
  lastLearned: (packId: string) => number
  choices: LearnChoices
  setIncluded: (packId: string, included: boolean) => void
  saving: boolean
  error: boolean
}

export function useLearnToday(): LearnToday {
  const queryClient = useQueryClient()
  const { data: session, isPending: sessionPending } = useQuery(sessionQuery)
  const userId = session?.user.id
  const options = learnTodayQuery(userId)
  const query = useQuery({ ...options, enabled: !sessionPending })
  const mutation = useMutation({
    mutationFn: async ({ packId, included }: { packId: string; included: boolean }) => {
      if (!userId) {
        writeGuestChoices({ ...readGuestChoices(), [packId]: included })
        return
      }
      const { error } = await apiFetch(`/api/learn-today/${encodeURIComponent(packId)}`, { body: { included } })
      if (error) throw error
    },
    onMutate: async ({ packId, included }) => {
      // A read still on its way would overwrite the change with the state before it.
      await queryClient.cancelQueries({ queryKey: options.queryKey })
      const before = queryClient.getQueryData(options.queryKey)
      queryClient.setQueryData(options.queryKey, (data) => (data ? { ...data, choices: { ...data.choices, [packId]: included } } : data))
      return { before }
    },
    onError: (_error, _vars, context) => {
      if (context?.before) queryClient.setQueryData(options.queryKey, context.before)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: options.queryKey }),
  })

  // Sessions the server does not have yet count as started too.
  const pending = userId ? outboxEntries(userId).map((entry) => entry.upload) : guestSessions()
  const started = new Set([...(query.data?.started ?? []), ...pending.map((upload) => upload.packId)])
  const last: Record<string, number> = { ...query.data?.last }
  for (const upload of pending) last[upload.packId] = Math.max(last[upload.packId] ?? 0, upload.finishedAt)
  const choices = query.data?.choices ?? {}
  return {
    // Offline the choices are unknown; every started pack is shown then.
    ready: !!query.data || query.isError,
    has: (packId) => isSelected(packId, started, choices),
    byStart: (packId) => !Object.hasOwn(choices, packId) && started.has(packId),
    started: (packId) => started.has(packId),
    lastLearned: (packId) => last[packId] ?? 0,
    choices,
    setIncluded: (packId, included) => mutation.mutate({ packId, included }),
    saving: mutation.isPending,
    error: mutation.isError || query.isError,
  }
}

/** Once signed in, before the account's selection is read: the choices made as a guest move to the account. */
async function adoptGuestChoices(): Promise<void> {
  const choices = readGuestChoices()
  for (const [packId, included] of Object.entries(choices)) {
    const { error } = await apiFetch(`/api/learn-today/${encodeURIComponent(packId)}`, { body: { included } })
    // A pack that no longer exists is dropped; anything else is tried again next time.
    if (!error || error.status === 404) delete choices[packId]
  }
  writeGuestChoices(choices)
}
