import type { GemTier } from "./awards"

// The public profile at /user/<username>: opt-in, private by default. The settings live in
// public_profile; what a visitor gets is built by the Worker (src/worker/profile/data.ts) from the
// sections switched on, and never contains the email address, sign-in methods, single answers,
// mistakes, what is due, times of day or the account's role.

export const PROFILE_SECTIONS = ["streak", "calendar", "gems", "topics", "map"] as const
export type ProfileSection = (typeof PROFILE_SECTIONS)[number]

export type ProfileSections = Record<ProfileSection, boolean>

/** What each section shows when the learner has not chosen; the profile itself starts private. */
export const DEFAULT_SECTIONS: ProfileSections = { streak: true, calendar: true, gems: true, topics: true, map: true }

/** Stored sections (JSON, possibly partial or from an older version) merged over the defaults. */
export function readSections(json: string | null | undefined): ProfileSections {
  let stored: unknown
  try {
    stored = json ? JSON.parse(json) : null
  } catch {
    stored = null
  }
  const out = { ...DEFAULT_SECTIONS }
  if (!stored || typeof stored !== "object") return out
  for (const section of PROFILE_SECTIONS) {
    const value = (stored as Record<string, unknown>)[section]
    if (typeof value === "boolean") out[section] = value
  }
  return out
}

/** The owner's settings as the settings page reads and writes them. */
export interface ProfileSettings {
  enabled: boolean
  indexable: boolean
  sections: ProfileSections
}

/** Weeks of learning days on the profile. */
export const CALENDAR_WEEKS = 30

/** Shade of a learning day, 0 (none) to 4 (busiest), relative to the busiest day shown. */
export type DayShade = 0 | 1 | 2 | 3 | 4

/** An item's level on the profile map: the same four levels as the statistics, in brand tones. */
export type MapLevel = "new" | "learning" | "consolidated" | "mastered"

export interface PublicTopic {
  packId: string
  /** Items of the pack that are at least consolidated in every exercise practised. */
  known: number
  count: number
  /** Highest gem earned in the pack. */
  gem: GemTier
  /** Level per item key, only for packs with a map and only when the map section is on (it needs the topics). */
  map?: Record<string, MapLevel>
}

/** GET /api/users/:username: a public profile with only the sections its owner switched on. */
export interface PublicProfile {
  username: string
  /** Month the account was created, YYYY-MM. */
  since: string
  streak?: { current: number; record: number; days: number; firstDay: string | null }
  calendar?: { today: string; days: Record<string, DayShade> }
  gems?: { tiers: Record<"1" | "2" | "3" | "4" | "5", number> }
  /** Distinct items known across the topics shown; only with the topics section. */
  known?: number
  topics?: PublicTopic[]
}

/** Shade of a day's answer count against the busiest day shown. */
export function dayShade(count: number, max: number): DayShade {
  if (!count || max <= 0) return 0
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4))) as DayShade
}
