import { DIFFICULTIES, MODULES_WITH_DIFFICULTY } from "@shared/exercises/registry"
import { gemTier, nextGem, type GemTier } from "@shared/awards"
import { Gem, gemName } from "@/components/awards/gem"
import { clock, difficultyTitle, exerciseTitle } from "@/components/learn/labels"
import { localized, type ContentPack } from "@/lib/content"
import type { LearnerStats } from "@/lib/learning/stats"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"

// "Vitrine": one shelf row per gem slot of the learner's topics (exercise, and difficulty where
// the exercise has levels) with a place for each of the five gems. A best time trial fills every
// place up to the gem it reached; the places still open stay grey.

const TIERS = [1, 2, 3, 4, 5] as const

/** One gem slot per exercise and, for modules with levels, per difficulty. */
export function gemSlots(pack: ContentPack) {
  return pack.exercises.flatMap((exercise) => {
    const leveled = exercise.modules.some((module) => MODULES_WITH_DIFFICULTY.includes(module.type))
    return leveled ? DIFFICULTIES.map((difficulty) => ({ exerciseId: exercise.id, difficulty: difficulty as string })) : [{ exerciseId: exercise.id, difficulty: "" }]
  })
}

export function Showcase({ packs, bests }: { packs: ContentPack[]; bests: LearnerStats["bests"] }) {
  const format = new Intl.NumberFormat(getLocale(), { maximumFractionDigits: 1 })
  const groups = packs.map((pack) => ({
    pack,
    rows: gemSlots(pack).map((slot) => {
      const best = bests.find((b) => b.packId === pack.id && b.exerciseId === slot.exerciseId && b.format === "time-trial" && b.difficulty === slot.difficulty)
      const tier: GemTier = best ? gemTier(best.scorePercent) : 0
      return { ...slot, best, tier }
    }),
  }))
  const places = groups.reduce((sum, group) => sum + group.rows.length * TIERS.length, 0)
  const earned = groups.reduce((sum, group) => sum + group.rows.reduce((s, row) => s + row.tier, 0), 0)
  return (
    <section className="flex flex-col gap-3.5 rounded-2xl border bg-card px-4 py-[18px] shadow-card md:px-5" data-testid="showcase">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{m.stats_vitrine()}</h2>
        <span className="text-xs text-muted-foreground" data-testid="showcase-count">
          {m.stats_vitrine_count({ earned, total: places })}
        </span>
      </div>
      {earned === 0 && <p className="text-[13px] text-muted-foreground">{m.stats_gems_empty()}</p>}
      <div className="grid grid-cols-[minmax(0,1fr)_repeat(5,36px)] items-center gap-1.5 sm:grid-cols-[minmax(0,1fr)_repeat(5,minmax(0,1fr))] md:grid-cols-[200px_repeat(5,minmax(0,1fr))]">
        <span />
        {TIERS.map((tier) => (
          <span key={tier} className="hidden truncate text-center text-[11px] text-muted-foreground-2 sm:block">
            {gemName(tier)}
          </span>
        ))}
        {groups.map((group) => (
          <div key={group.pack.id} role="group" aria-label={localized(group.pack.title)} className="col-span-full grid grid-cols-subgrid items-center gap-y-1.5" data-testid={`showcase-${group.pack.id}`}>
            <span className="col-span-full pt-2 text-xs font-medium text-foreground">{localized(group.pack.title)}</span>
            {group.rows.map((row) => {
              const name = [exerciseTitle(row.exerciseId), row.difficulty ? difficultyTitle(row.difficulty as (typeof DIFFICULTIES)[number]) : null].filter(Boolean).join(" · ")
              const next = row.best ? nextGem(row.best.scorePercent) : null
              const note = row.best
                ? `${format.format(row.best.scorePercent)} % · ${clock(row.best.timeMs)}${next ? ` · ${m.gem_next({ missing: format.format(next.missing), gem: gemName(next.tier) })}` : ""}`
                : gemName(0)
              return (
                <div key={`${row.exerciseId}:${row.difficulty}`} className="col-span-full grid grid-cols-subgrid items-center" data-testid={`gem-${row.exerciseId}-${row.difficulty || "all"}`} data-tier={row.tier} title={note}>
                  <span className="text-xs leading-tight text-muted-foreground">{name}</span>
                  {TIERS.map((tier) => {
                    const got = tier <= row.tier
                    return (
                      <span
                        key={tier}
                        className={cn("flex h-10 items-center justify-center rounded-[10px] border", got ? "border-border-strong bg-secondary" : "opacity-60 grayscale")}
                        data-got={got}
                      >
                        <Gem tier={tier} size={24} decorative={!got} label={got ? `${localized(group.pack.title)}, ${name}: ${gemName(tier)}` : undefined} />
                      </span>
                    )
                  })}
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </section>
  )
}
