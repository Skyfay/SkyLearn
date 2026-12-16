import type { ReactNode } from "react"
import { gemStone, GEM_THRESHOLDS, type GemStone, type GemTier } from "@shared/awards"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// The gem badges of the design canvas (variant A2): a round frame with one stone per tier, each
// in its own colour and cut (oval topaz, emerald cut, trillion amethyst, round ruby, brilliant
// diamond), and a dashed outline for "not earned yet". Drawn on a 64 unit grid.

const v = (name: string) => `var(--gem-${name})`

const brilliant = {
  table: "24,20 40,20 42,29 22,29",
  left: "24,20 22,29 12,29",
  right: "40,20 52,29 42,29",
  pavilionLeft: "12,29 22,29 32,53",
  pavilionMid: "22,29 42,29 32,53",
  pavilionRight: "42,29 52,29 32,53",
}

const rubyOuter = "49.55,40.27 39.27,50.55 24.73,50.55 14.45,40.27 14.45,25.73 24.73,15.45 39.27,15.45 49.55,25.73"
const rubyTable = "42,33 39.07,40.07 32,43 24.93,40.07 22,33 24.93,25.93 32,23 39.07,25.93"
const rubyFacets: [string, boolean][] = [
  ["49.55,25.73 49.55,40.27 42,33", true],
  ["49.55,40.27 39.27,50.55 39.07,40.07", false],
  ["39.27,50.55 24.73,50.55 32,43", true],
  ["24.73,50.55 14.45,40.27 24.93,40.07", false],
  ["14.45,40.27 14.45,25.73 22,33", true],
  ["14.45,25.73 24.73,15.45 24.93,25.93", false],
  ["24.73,15.45 39.27,15.45 32,23", true],
  ["39.27,15.45 49.55,25.73 39.07,25.93", false],
]

const sparkle = (x: number, y: number, r: number) => `M${x} ${y - r} Q${x} ${y} ${x + r} ${y} Q${x} ${y} ${x} ${y + r} Q${x} ${y} ${x - r} ${y} Q${x} ${y} ${x} ${y - r} Z`

const stones: Record<GemStone, ReactNode> = {
  topaz: (
    <>
      <ellipse cx="32" cy="33" rx="19" ry="14" fill={v("topaz-deep")} />
      <ellipse cx="32" cy="33" rx="15.5" ry="11" fill={v("topaz")} />
      <path d="M16.5 33 L24 26 L32 22 L40 26 L47.5 33 L40 40 L32 44 L24 40 Z" fill={v("topaz-light")} opacity=".45" />
      <ellipse cx="32" cy="33" rx="8" ry="5.5" fill={v("topaz-light")} />
    </>
  ),
  emerald: (
    <>
      <polygon points="21,17 43,17 49,23 49,43 43,49 21,49 15,43 15,23" fill={v("emerald-deep")} />
      <polygon points="24,21 40,21 45,26 45,40 40,45 24,45 19,40 19,26" fill={v("emerald")} />
      <rect x="25" y="26" width="14" height="14" fill={v("emerald-light")} opacity=".9" />
      <rect x="25" y="26" width="14" height="4" fill={v("sparkle")} opacity=".35" />
    </>
  ),
  amethyst: (
    <>
      <polygon points="32,13 52,47 12,47" fill={v("amethyst-deep")} stroke={v("amethyst-deep")} strokeWidth="4" strokeLinejoin="round" />
      <polygon points="32,19 47,44 17,44" fill={v("amethyst")} />
      <polygon points="32,27 39,39 25,39" fill={v("amethyst-light")} />
      <path d="M32 19 L32 27 M47 44 L39 39 M17 44 L25 39" stroke={v("amethyst-light")} strokeOpacity=".6" strokeWidth="1" />
    </>
  ),
  ruby: (
    <>
      <polygon points={rubyOuter} fill={v("ruby-deep")} />
      {rubyFacets.map(([points, light]) => (
        <polygon key={points} points={points} fill={light ? v("ruby-light") : v("ruby")} opacity={light ? 0.55 : 1} />
      ))}
      <polygon points={rubyTable} fill={v("ruby")} />
      <polygon points={rubyTable} fill="none" stroke={v("ruby-light")} strokeOpacity=".7" strokeWidth="1" />
      <circle cx="28.5" cy="29.5" r="1.6" fill={v("sparkle")} opacity=".5" />
    </>
  ),
  diamond: (
    <>
      <polygon points={brilliant.table} fill={v("sparkle")} />
      <polygon points={brilliant.left} fill={v("diamond-light")} />
      <polygon points={brilliant.right} fill={v("diamond")} />
      <polygon points={brilliant.pavilionLeft} fill={v("diamond-light")} />
      <polygon points={brilliant.pavilionMid} fill={v("diamond")} />
      <polygon points={brilliant.pavilionRight} fill={v("diamond-deep")} />
      <path d={sparkle(50, 15, 5)} fill={v("sparkle")} />
      <path d={sparkle(14, 44, 3.2)} fill={v("sparkle")} />
      <path d={sparkle(47, 48, 2.4)} fill={v("sparkle")} />
    </>
  ),
}

const ring: Record<GemStone, string> = {
  topaz: v("topaz"),
  emerald: v("emerald"),
  amethyst: v("amethyst"),
  ruby: v("ruby"),
  diamond: v("diamond"),
}

export function gemName(tier: GemTier): string {
  const stone = gemStone(tier)
  if (!stone) return m.gem_none()
  return { topaz: m.gem_topaz, emerald: m.gem_emerald, amethyst: m.gem_amethyst, ruby: m.gem_ruby, diamond: m.gem_diamond }[stone]()
}

/** "from 70 %", "100 %", "below 50 %". */
export function gemRange(tier: GemTier): string {
  if (!tier) return m.gem_below({ percent: GEM_THRESHOLDS[0] })
  const threshold = GEM_THRESHOLDS[tier - 1]
  return threshold === 100 ? "100 %" : m.gem_from({ percent: threshold })
}

/**
 * One gem badge. `label` replaces the stone's name for screen readers (e.g. "Ruby, Hard"); pass
 * `decorative` when the text next to it already says it.
 */
export function Gem({ tier, size = 26, label, decorative, className }: { tier: GemTier; size?: number; label?: string; decorative?: boolean; className?: string }) {
  const stone = gemStone(tier)
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      className={cn("block flex-none", className)}
      data-gem={tier}
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label ?? gemName(tier) })}
    >
      {stone ? (
        <>
          <circle cx="32" cy="32" r="29" className="fill-secondary" stroke={ring[stone]} strokeOpacity=".6" strokeWidth={stone === "diamond" ? 2 : 1.5} />
          {stones[stone]}
        </>
      ) : (
        <g className="stroke-border-strong" fill="none" strokeWidth="1.2" strokeLinejoin="round">
          <circle cx="32" cy="32" r="29" className="fill-secondary" strokeWidth="1.5" strokeDasharray="3 3" />
          {Object.values(brilliant).map((points) => (
            <polygon key={points} points={points} />
          ))}
        </g>
      )}
    </svg>
  )
}
