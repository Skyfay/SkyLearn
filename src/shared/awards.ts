// Gem badges. A complete run (a time trial: every item of the pack once) gets a percentage; the
// best one per pack, exercise, format and difficulty (personal_best) earns a gem. Tiers are stored
// and passed around as plain numbers 1 to 5; which stone stands for a tier is only presentation
// (design variant A2). Thresholds live here and nowhere else, so changing them needs no migration.

export type GemTier = 0 | 1 | 2 | 3 | 4 | 5

/** Lowest percentage of each tier, tier 1 first. */
export const GEM_THRESHOLDS = [50, 70, 80, 90, 100] as const

/** Stone of each tier (1–5), for the UI and its messages. */
export const GEM_STONES = ["topaz", "emerald", "amethyst", "ruby", "diamond"] as const
export type GemStone = (typeof GEM_STONES)[number]

/** The tier a percentage earns; 0 below the first threshold. */
export function gemTier(percent: number): GemTier {
  let tier = 0
  for (const [index, threshold] of GEM_THRESHOLDS.entries()) if (percent >= threshold) tier = index + 1
  return tier as GemTier
}

export function gemStone(tier: GemTier): GemStone | null {
  return tier ? GEM_STONES[tier - 1] : null
}

/** The next tier above a percentage and how many points are missing; null at the top. */
export function nextGem(percent: number): { tier: GemTier; missing: number } | null {
  const tier = gemTier(percent)
  const threshold: number | undefined = GEM_THRESHOLDS[tier as number]
  if (threshold === undefined) return null
  return { tier: (tier + 1) as GemTier, missing: Math.round((threshold - percent) * 10) / 10 }
}
