import { queryOptions } from "@tanstack/react-query"
import { PROFILE_SECTIONS, type ProfileSettings, type PublicProfile } from "@shared/profile"
import { apiFetch, type ApiError } from "@/lib/api"
import { localizeHref } from "@/paraglide/runtime.js"

// The public profile: the owner's settings (GET/POST /api/profile) and a profile as visitors see
// it (GET /api/users/:username). Private and unknown names both answer 404.

export interface OwnProfile {
  settings: ProfileSettings
  /** Offer to share the profile after the first diamond or, after "Later", the next one; null: not now. */
  shareHint: "first" | "next" | null
}

export const ownProfileQuery = queryOptions({
  queryKey: ["profile", "own"],
  queryFn: async (): Promise<OwnProfile> => {
    const { data, error } = await apiFetch<OwnProfile>("/api/profile")
    if (error) throw error
    return data
  },
  staleTime: 30_000,
})

export function publicProfileQuery(username: string) {
  return queryOptions({
    queryKey: ["profile", "public", username.toLowerCase()],
    queryFn: async (): Promise<PublicProfile | null> => {
      const { data, error } = await apiFetch<PublicProfile>(`/api/users/${encodeURIComponent(username)}`)
      if (error?.status === 404) return null
      if (error) throw error
      return data
    },
    staleTime: 30_000,
    retry: false,
  })
}

export async function saveProfileSettings(settings: ProfileSettings): Promise<ApiError | null> {
  return (await apiFetch("/api/profile", { body: settings })).error
}

export async function answerShareHint(action: "later" | "never"): Promise<ApiError | null> {
  return (await apiFetch("/api/profile/hint", { body: { action } })).error
}

/** Path of a profile in the current language. */
export function profilePath(username: string): string {
  return localizeHref(`/user/${encodeURIComponent(username)}`)
}

/** The full address of a profile, to copy and share. */
export function profileUrl(username: string): string {
  return new URL(profilePath(username), location.origin).href
}

/** The address without the scheme, as the settings show it: "skylearn.app/user/". */
export function profileUrlPrefix(): string {
  return `${location.host}${localizeHref("/user/").replace(/\/$/, "")}/`
}

/** Sections visible to visitors; the map counts only with the topics it opens from. */
export function visibleSections(settings: ProfileSettings): number {
  return PROFILE_SECTIONS.filter((section) => settings.sections[section] && (section !== "map" || settings.sections.topics)).length
}

/** Copies a text; false where the browser refuses. */
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    return false
  }
}
