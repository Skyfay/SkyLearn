import contentIndex from "virtual:skylearn/content-index"
import { loadScheduler } from "@shared/learning/fsrs"
import { localize, type Instance } from "@shared/instance"
import type { PublicProfile } from "@shared/profile"
import { m } from "../../client/paraglide/messages.js"
import type { Locale } from "../../client/paraglide/runtime.js"
import type { PrismaClient } from "../db/client"
import { findPublicOwner, loadProfileSource, type PublicOwner } from "../db/profile"
import { shortHash } from "../html"
import type { ContentIndex as PageContentIndex } from "../seo/pages"
import { buildProfile, datasetsOf, previewFacts } from "./data"
import type { OgFacts } from "./og"

// One place that turns a username into what a visitor may see: the profile itself (API), the
// head of its page (seo/pages.ts) and its link preview image (og.ts) all go through here, so a
// private, unknown, unfinished or banned account is the same "not found" everywhere.

export interface LoadedProfile {
  owner: PublicOwner
  profile: PublicProfile
}

export async function loadPublicProfile(prisma: PrismaClient, username: string, now = Date.now()): Promise<LoadedProfile | null> {
  const owner = await findPublicOwner(prisma, username, new Date(now))
  if (!owner) return null
  const source = await loadProfileSource(prisma, owner.id, Object.keys(contentIndex.packs), (packs) => datasetsOf(contentIndex, packs))
  return { owner, profile: buildProfile(owner, source, contentIndex, await loadScheduler(), now) }
}

/** The texts of the link preview in one language. */
export function ogFacts(profile: PublicProfile, instance: Instance, host: string, locale: Locale, packs: PageContentIndex | null): OgFacts {
  const facts = previewFacts(profile)
  const stats: OgFacts["stats"] = []
  if (facts.streak !== null) stats.push({ value: String(facts.streak), label: m.profile_og_streak({ count: facts.streak }, { locale }) })
  if (facts.topic) {
    const pack = packs?.packs.find((p) => p.id === facts.topic!.packId)
    if (pack) stats.push({ value: `${facts.topic.known}/${facts.topic.count}`, label: localize(pack.title, locale) })
  }
  if (facts.gems !== null) stats.push({ value: String(facts.gems), label: m.profile_og_gems({ count: facts.gems }, { locale }) })
  return { username: profile.username, app: instance.name, host, tagline: m.profile_og_tagline({ app: instance.name }, { locale }), stats }
}

/** Address of the preview image; it changes whenever the picture would, so link previews refresh. */
export function ogImagePath(profile: PublicProfile, locale: Locale): string {
  const version = shortHash(JSON.stringify([profile.username, locale, previewFacts(profile)]))
  return `/api/users/${encodeURIComponent(profile.username)}/og.png?lang=${locale}&v=${version}`
}
