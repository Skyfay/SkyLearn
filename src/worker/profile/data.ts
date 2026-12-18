import { gemTier } from "@shared/awards"
import { progressLevel, type Scheduler } from "@shared/learning/fsrs"
import { daysBefore, streak } from "@shared/learning/streak"
import type { ContentIndex } from "@shared/learning/upload"
import { localTime } from "@shared/notifications"
import { CALENDAR_WEEKS, dayShade, type DayShade, type MapLevel, type PublicProfile, type PublicTopic } from "@shared/profile"
import type { StoredCard } from "../db/learning"
import type { ProfileSource, PublicOwner } from "../db/profile"

// Builds what a visitor of /user/<username> gets. Only the sections the owner switched on, and
// only aggregates: per topic how many items are known (and per item its level for the map), the
// streak, the learning days as shades without times, and how many gems of each kind. Never single
// answers, mistakes, what is due, the email address, sign-in methods or the role.

const LEVEL_ORDER: MapLevel[] = ["new", "learning", "consolidated", "mastered"]

/** The datasets of the packs a learner started, as far as this version ships them. */
export function datasetsOf(index: ContentIndex, packs: readonly string[]): string[] {
  return [...new Set(packs.flatMap((id) => (Object.hasOwn(index.packs, id) ? [index.packs[id].dataset] : [])))]
}

/** "Today" for the learner: in their time zone when they set one (notifications), else UTC. */
export function learnerToday(now: number, timezone: string | null): string {
  if (timezone) {
    try {
      return localTime(now, timezone).date
    } catch {
      // An unknown zone falls back to UTC.
    }
  }
  return new Date(now).toISOString().slice(0, 10)
}

/** An item's level over the exercises of a pack it was practised in: the weakest, new if none. */
function itemLevels(keys: readonly string[], exercises: readonly string[], cards: StoredCard[], sched: Scheduler, now: number): Map<string, MapLevel> {
  const byCard = new Map(cards.map((card) => [`${card.itemKey}\u0000${card.exerciseId}`, card]))
  const out = new Map<string, MapLevel>()
  for (const key of keys) {
    let level: MapLevel | null = null
    for (const exercise of exercises) {
      const card = byCard.get(`${key}\u0000${exercise}`)
      if (!card || card.state === 0) continue
      const own = progressLevel(sched, card, now)
      if (level === null || LEVEL_ORDER.indexOf(own) < LEVEL_ORDER.indexOf(level)) level = own
    }
    out.set(key, level ?? "new")
  }
  return out
}

const isKnown = (level: MapLevel) => level === "consolidated" || level === "mastered"

export function buildProfile(owner: PublicOwner, source: ProfileSource, index: ContentIndex, sched: Scheduler, now: number): PublicProfile {
  const { sections } = owner
  const profile: PublicProfile = { username: owner.username, since: owner.createdAt.toISOString().slice(0, 7) }
  const today = learnerToday(now, source.timezone)

  if (sections.streak) {
    const run = streak(source.days.map((day) => day.date), today)
    profile.streak = { current: run.current, record: run.record, days: source.dayCount, firstDay: source.firstDay }
  }

  if (sections.calendar) {
    // The weeks shown end with the current one (Monday first), as on the statistics page.
    const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7
    const first = daysBefore(today, weekday + 7 * (CALENDAR_WEEKS - 1))
    const shown = source.days.filter((day) => day.date >= first && day.date <= today)
    const max = Math.max(0, ...shown.map((day) => day.reviews))
    const days: Record<string, DayShade> = {}
    for (const day of shown) days[day.date] = dayShade(day.reviews, max)
    profile.calendar = { today, days }
  }

  const shipped = (id: string) => Object.hasOwn(index.packs, id)
  if (sections.gems) {
    const tiers = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 }
    for (const best of source.bests) {
      const tier = gemTier(best.scorePercent)
      if (tier && shipped(best.packId)) tiers[String(tier) as keyof typeof tiers]++
    }
    profile.gems = { tiers }
  }

  // The map opens from a topic's row, so it needs the topics section.
  if (sections.topics) {
    const known = new Set<string>()
    const topics: PublicTopic[] = []
    for (const packId of source.started) {
      if (!shipped(packId)) continue
      const pack = index.packs[packId]
      const exercises = pack.exercises.map((exercise) => exercise.id)
      const levels = itemLevels(pack.items, exercises, source.cards.get(pack.dataset) ?? [], sched, now)
      let count = 0
      for (const [key, level] of levels)
        if (isKnown(level)) {
          count++
          known.add(`${pack.dataset}\u0000${key}`)
        }
      // A topic's gem comes from the personal bests, so it stays hidden when the gems section is off.
      let gem = 0
      if (sections.gems) for (const best of source.bests) if (best.packId === packId) gem = Math.max(gem, gemTier(best.scorePercent))
      const topic: PublicTopic = { packId, known: count, count: pack.items.length, gem: gem as PublicTopic["gem"] }
      if (sections.map && pack.exercises.some((exercise) => exercise.modules.includes("map-tap"))) topic.map = Object.fromEntries(levels)
      topics.push(topic)
    }
    topics.sort((a, b) => b.known / (b.count || 1) - a.known / (a.count || 1) || a.packId.localeCompare(b.packId))
    profile.topics = topics
    profile.known = known.size
  }
  return profile
}

/** The short version of a profile the link preview image shows; changes to it give the image a new address. */
export function previewFacts(profile: PublicProfile): { streak: number | null; topic: { packId: string; known: number; count: number } | null; gems: number | null } {
  const best = profile.topics ? [...profile.topics].sort((a, b) => b.known - a.known)[0] : undefined
  return {
    streak: profile.streak ? profile.streak.current : null,
    topic: best && best.known > 0 ? { packId: best.packId, known: best.known, count: best.count } : null,
    gems: profile.gems ? Object.values(profile.gems.tiers).reduce((sum, n) => sum + n, 0) : null,
  }
}
