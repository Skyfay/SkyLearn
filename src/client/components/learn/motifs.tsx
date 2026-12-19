import type { CSSProperties, ReactNode } from "react"
import { useOutlines } from "@/lib/content"
import { cn } from "@/lib/utils"

// The pictures behind topic cards (design canvas, "Regionen A" and "Themen C"): a region's outline
// as a fine line in the accent colour, and one motif per collection. All decoration: aria-hidden,
// colours only from tokens (the accent via text-primary and currentColor, the faint fill via
// fill-foreground).

/** Fades a picture out towards the left, so the text in front stays readable. */
export const fadeLeft = (from = 45): CSSProperties => ({
  maskImage: `linear-gradient(to right, transparent, black ${from}%)`,
  WebkitMaskImage: `linear-gradient(to right, transparent, black ${from}%)`,
})

/**
 * The outline of a region (europe, africa, ..., world) from the content build; nothing for groups
 * without a map. Place it with `className` (absolute, size) and `style`.
 */
export function RegionOutline({ id, className, style, strokeWidth = 1.1 }: { id: string; className?: string; style?: CSSProperties; strokeWidth?: number }) {
  const outlines = useOutlines()
  const outline = outlines?.[id]
  if (!outline?.d) return null
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${outline.width} ${outline.height}`}
      preserveAspectRatio="xMaxYMid meet"
      className={cn("pointer-events-none text-primary", className)}
      style={style}
      data-testid={`outline-${id}`}
    >
      <path
        d={outline.d}
        className="fill-foreground"
        fillOpacity={0.06}
        stroke="currentColor"
        strokeOpacity={0.6}
        strokeWidth={strokeWidth}
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}

/**
 * The motif of a collection as a faint watermark in the top right corner of a tile, the way a
 * region's outline sits on the group cards of a collection: small, at low opacity and fading out
 * towards the text. `className` and `style` override the box (absolute, size, opacity).
 */
export function CollectionMotif({ id, className, style }: { id: string; className?: string; style?: CSSProperties }) {
  const Motif = motifs[id]
  if (!Motif) return null
  return (
    <span
      className={cn("pointer-events-none absolute -top-1 -right-2 h-[120px] w-[60%] text-primary opacity-45", className)}
      style={{ ...fadeLeft(50), ...style }}
      data-testid={`collection-motif-${id}`}
    >
      <Motif className="absolute inset-0 size-full [&_*]:[vector-effect:non-scaling-stroke]" />
    </span>
  )
}

interface MotifProps {
  className?: string
  style?: CSSProperties
}

/** A wireframe globe. */
function Globe({ className, style }: MotifProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 200" preserveAspectRatio="xMaxYMid meet" className={className} style={style}>
      <g stroke="currentColor" strokeOpacity={0.5} fill="none" strokeWidth={1}>
        <circle cx="100" cy="100" r="90" />
        <ellipse cx="100" cy="100" rx="30" ry="90" />
        <ellipse cx="100" cy="100" rx="60" ry="90" />
        <line x1="100" y1="10" x2="100" y2="190" />
        <line x1="31" y1="40" x2="169" y2="40" />
        <line x1="15" y1="70" x2="185" y2="70" />
        <line x1="10" y1="100" x2="190" y2="100" />
        <line x1="15" y1="130" x2="185" y2="130" />
        <line x1="31" y1="160" x2="169" y2="160" />
      </g>
    </svg>
  )
}

/** A temple front: pediment, entablature, five columns, steps. */
function Temple({ className, style }: MotifProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 150" preserveAspectRatio="xMaxYMid meet" className={className} style={style}>
      <g stroke="currentColor" strokeOpacity={0.5} fill="none" strokeWidth={1.2} strokeLinejoin="round">
        <path d="M20 52 L100 14 L180 52 Z" className="fill-foreground" fillOpacity={0.04} />
        <line x1="16" y1="58" x2="184" y2="58" />
        <line x1="16" y1="132" x2="184" y2="132" />
        <line x1="8" y1="140" x2="192" y2="140" />
        {[30, 60, 90, 120, 150].map((x) => (
          <g key={x}>
            <rect x={x} y="62" width="12" height="66" rx="1" />
            <line x1={x + 6} y1="66" x2={x + 6} y2="124" strokeOpacity={0.25} />
          </g>
        ))}
        <circle cx="100" cy="38" r="5" />
      </g>
    </svg>
  )
}

/** Cells of the periodic table: [column, row], the f-block in rows 8.5 and 9.5. */
const PERIODIC_CELLS: [number, number][] = (() => {
  const cells: [number, number][] = [
    [1, 1],
    [18, 1],
  ]
  for (const row of [2, 3]) for (const col of [1, 2, 13, 14, 15, 16, 17, 18]) cells.push([col, row])
  for (let row = 4; row <= 7; row++) for (let col = 1; col <= 18; col++) cells.push([col, row])
  for (const row of [8.5, 9.5]) for (let col = 3; col <= 17; col++) cells.push([col, row])
  return cells
})()

function PeriodicTable({ className, style }: MotifProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 120" preserveAspectRatio="xMaxYMid meet" className={className} style={style}>
      {PERIODIC_CELLS.map(([col, row]) => {
        const first = col === 1 && row === 1
        return (
          <rect
            key={`${col}-${row}`}
            x={8 + (col - 1) * 10.4}
            y={6 + (row - 1) * 10.6}
            width="9"
            height="9"
            rx="2"
            className={first ? "fill-primary" : "fill-foreground"}
            fillOpacity={first ? 0.85 : 0.04}
            stroke="currentColor"
            strokeOpacity={first ? 0 : 0.35}
            strokeWidth={0.7}
          />
        )
      })}
    </svg>
  )
}

function Orbits({ className, style }: MotifProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 170" preserveAspectRatio="xMaxYMid meet" className={className} style={style}>
      <g fill="none" stroke="currentColor" strokeWidth={1} transform="rotate(-18 110 80)">
        <ellipse cx="110" cy="80" rx="34" ry="14" strokeOpacity={0.55} />
        <ellipse cx="110" cy="80" rx="62" ry="26" strokeOpacity={0.45} />
        <ellipse cx="110" cy="80" rx="92" ry="40" strokeOpacity={0.35} />
        <ellipse cx="110" cy="80" rx="122" ry="54" strokeOpacity={0.25} />
      </g>
      <circle cx="110" cy="80" r="11" className="fill-primary" fillOpacity={0.85} />
      <circle cx="171" cy="61" r="4" className="fill-foreground" fillOpacity={0.6} />
      <circle cx="54" cy="104" r="5" className="fill-foreground" fillOpacity={0.35} />
      <circle cx="140" cy="125" r="3" className="fill-foreground" fillOpacity={0.5} />
      {[
        [20, 20],
        [46, 50],
        [160, 14],
        [190, 120],
      ].map(([cx, cy]) => (
        <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r="1" className="fill-foreground" fillOpacity={0.5} />
      ))}
    </svg>
  )
}

/** Accent dots of the numbers grid (a small "multiplication" shape). */
const NUMBER_ACCENTS = new Set(["6-6", "7-6", "6-7", "7-7", "8-7", "7-8", "8-8"])

function Numbers({ className, style }: MotifProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 170" preserveAspectRatio="xMaxYMid meet" className={className} style={style}>
      {Array.from({ length: 100 }, (_, i) => {
        const col = i % 10
        const row = Math.floor(i / 10)
        const accent = NUMBER_ACCENTS.has(`${col}-${row}`)
        return <circle key={i} cx={64 + col * 13} cy={20 + row * 13} r={accent ? 3 : 1.6} className={accent ? "fill-primary" : "fill-foreground"} fillOpacity={accent ? 0.9 : 0.18} />
      })}
      <text x="8" y="150" fontFamily="var(--font-mono)" fontSize="54" fontWeight="600" fill="none" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.2}>
        XII
      </text>
    </svg>
  )
}

/** A quiz card: a question bubble over four answer buttons, one of them marked. */
function Quiz({ className, style }: MotifProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 200 150" preserveAspectRatio="xMaxYMid meet" className={className} style={style}>
      <g stroke="currentColor" strokeOpacity={0.5} fill="none" strokeWidth={1.2} strokeLinejoin="round">
        <path d="M60 12 H176 a8 8 0 0 1 8 8 V50 a8 8 0 0 1 -8 8 H96 L84 70 V58 H60 a8 8 0 0 1 -8 -8 V20 a8 8 0 0 1 8 -8 Z" className="fill-foreground" fillOpacity={0.04} />
        <line x1="68" y1="28" x2="160" y2="28" strokeOpacity={0.3} />
        <line x1="68" y1="42" x2="136" y2="42" strokeOpacity={0.3} />
        {[
          [52, 82],
          [122, 82],
          [52, 114],
          [122, 114],
        ].map(([x, y], i) => (
          <rect key={i} x={x} y={y} width="62" height="24" rx="6" className={i === 1 ? "fill-primary" : undefined} fillOpacity={i === 1 ? 0.18 : undefined} />
        ))}
      </g>
    </svg>
  )
}

/** The countries of the regions collection as outlines: Germany, and Switzerland south of it. */
function Regions({ className, style }: MotifProps) {
  return (
    <span className={className} style={style}>
      <RegionOutline id="germany" strokeWidth={1.3} className="absolute top-[8%] right-[8%] h-[68%] w-[50%]" />
      <RegionOutline id="switzerland" strokeWidth={1.3} className="absolute right-[30%] bottom-[2%] h-[22%] w-[36%]" />
    </span>
  )
}

const motifs: Record<string, (props: MotifProps) => ReactNode> = {
  geography: Globe,
  regions: Regions,
  mythology: Temple,
  chemistry: PeriodicTable,
  space: Orbits,
  numbers: Numbers,
  quiz: Quiz,
}

/**
 * Motifs for the groups of collections without maps (Greek gods, planets, moons, the periodic
 * table, Roman numerals), drawn into a box the way a region's outline is: rows of the pack list and the group
 * cards of a collection. Lines keep their width however small the box is.
 */
const groupMotifs: Record<string, (props: MotifProps) => ReactNode> = {
  mythology: Temple,
  space: Orbits,
  chemistry: PeriodicTable,
  numbers: Numbers,
  quiz: Quiz,
}

export const hasGroupMotif = (collection: string) => collection in groupMotifs

/** The motif of a collection's group, placed with `className` (absolute, size) and `style`; nothing for collections without one. */
export function GroupMotif({ collection, className, style }: MotifProps & { collection: string }) {
  const Motif = groupMotifs[collection]
  if (!Motif) return null
  return (
    <span className="contents" data-testid={`group-motif-${collection}`}>
      <Motif className={cn("pointer-events-none text-primary [&_*]:[vector-effect:non-scaling-stroke]", className)} style={style} />
    </span>
  )
}
