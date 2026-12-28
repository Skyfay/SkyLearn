import { queryOptions, useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { packSettingsSchema, type PackSettings } from "@shared/learning/pack-settings"
import { apiFetch } from "@/lib/api"
import { sessionQuery } from "@/lib/session"

// How the learner wants to be asked in each pack (answer and difficulty). Signed in, it comes from
// /api/pack-settings and holds on every device; a guest's choices stay in this browser and move to
// the account the first time it is read after signing in, like the choices for "Learn now".

type SettingsByPack = Record<string, PackSettings>

const GUEST_KEY = "skylearn.pack-settings.guest"

function readGuest(): SettingsByPack {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "{}")
    if (!value || typeof value !== "object" || Array.isArray(value)) return {}
    return Object.fromEntries(
      Object.entries(value).flatMap(([packId, entry]) => {
        const parsed = packSettingsSchema.safeParse(entry)
        return parsed.success ? [[packId, parsed.data]] : []
      }),
    )
  } catch {
    return {}
  }
}

function writeGuest(settings: SettingsByPack) {
  try {
    if (Object.keys(settings).length) localStorage.setItem(GUEST_KEY, JSON.stringify(settings))
    else localStorage.removeItem(GUEST_KEY)
  } catch {
    // Storage blocked: the choice lasts until the page reloads.
  }
}

async function adoptGuest(): Promise<void> {
  const settings = readGuest()
  for (const [packId, change] of Object.entries(settings)) {
    const { error } = await apiFetch(`/api/pack-settings/${encodeURIComponent(packId)}`, { body: change })
    // A pack that no longer exists is dropped; anything else is tried again next time.
    if (!error || error.status === 404 || error.status === 400) delete settings[packId]
  }
  writeGuest(settings)
}

export function packSettingsQuery(userId: string | undefined) {
  return queryOptions({
    queryKey: ["pack-settings", userId ?? "guest"],
    queryFn: async (): Promise<SettingsByPack> => {
      if (!userId) return readGuest()
      await adoptGuest()
      const { data, error } = await apiFetch<{ settings: SettingsByPack }>("/api/pack-settings")
      if (error) throw error
      return data.settings
    },
    staleTime: 30_000,
  })
}

export interface PackSettingsState {
  /** False until the settings are known; offline the defaults apply. */
  ready: boolean
  of: (packId: string) => PackSettings
  change: (packId: string, change: PackSettings) => void
  error: boolean
}

export function usePackSettings(): PackSettingsState {
  const queryClient = useQueryClient()
  const { data: session, isPending: sessionPending } = useQuery(sessionQuery)
  const userId = session?.user.id
  const options = packSettingsQuery(userId)
  const query = useQuery({ ...options, enabled: !sessionPending })
  const mutation = useMutation({
    // One after another, so the last pick is the one that stays.
    scope: { id: "pack-settings" },
    mutationFn: async ({ packId, change }: { packId: string; change: PackSettings }) => {
      if (!userId) {
        const settings = readGuest()
        writeGuest({ ...settings, [packId]: { ...settings[packId], ...change } })
        return
      }
      const { error } = await apiFetch(`/api/pack-settings/${encodeURIComponent(packId)}`, { body: change })
      if (error) throw error
    },
    onMutate: async ({ packId, change }) => {
      // A read still on its way would overwrite the change with the state before it.
      await queryClient.cancelQueries({ queryKey: options.queryKey })
      queryClient.setQueryData(options.queryKey, (data) => ({ ...data, [packId]: { ...data?.[packId], ...change } }))
    },
    // Also after a failure: what the account really holds is shown again.
    onSettled: () => {
      if (queryClient.isMutating({ mutationKey: ["pack-settings"] }) <= 1) void queryClient.invalidateQueries({ queryKey: options.queryKey })
    },
    mutationKey: ["pack-settings"],
  })
  return {
    ready: !!query.data || query.isError,
    of: (packId) => query.data?.[packId] ?? {},
    change: (packId, change) => mutation.mutate({ packId, change }),
    error: mutation.isError,
  }
}
