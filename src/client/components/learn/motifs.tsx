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

/** The motif of a collection, positioned for a tile (scale it down with `className`). */
export function CollectionMotif({ id, className }: { id: string; className?: string }) {
  const motif = motifs[id]
  if (!motif) return null
  return <span className={cn("pointer-events-none absolute inset-0 text-primary", className)}>{motif}</span>
}

const motifSvg = "absolute"

const Globe = (
  <svg aria-hidden="true" viewBox="0 0 200 200" className={cn(motifSvg, "-top-[30px] -right-[50px] size-[230px]")}>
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

interface MotifProps {
  className?: string
  style?: CSSProperties
}

/** A temple front: pediment, entablature, five columns, steps; with `meander` a Greek key band under it. */
function Temple({ className, style, meander }: MotifProps & { meander?: boolean }) {
  return (
    <svg aria-hidden="true" viewBox={meander ? "0 0 200 172" : "0 0 200 150"} preserveAspectRatio="xMaxYMid meet" className={className} style={style}>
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
      {meander && (
        <g stroke="currentColor" strokeOpacity={0.45} fill="none" strokeWidth={1.2}>
          {Array.from({ length: 12 }, (_, i) => (
            <path key={i} transform={`translate(${4 + i * 16} 152)`} d="M0 14 V2 H12 V10 H6 V6 M0 14 H16" />
          ))}
        </g>
      )}
    </svg>
  )
}

/** A Greek key band along the bottom edge. */
const Meander = (
  <svg aria-hidden="true" viewBox="0 0 240 16" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 h-3.5 w-full opacity-60">
    <g stroke="currentColor" strokeOpacity={0.55} fill="none" strokeWidth={1.2}>
      {Array.from({ length: 15 }, (_, i) => (
        <path key={i} transform={`translate(${i * 16} 0)`} d="M0 14 V2 H12 V10 H6 V6 M0 14 H16" />
      ))}
    </g>
  </svg>
)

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

const Numbers = (
  <svg aria-hidden="true" viewBox="0 0 200 170" className={cn(motifSvg, "top-0 -right-2 h-[186px] w-[220px]")}>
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

/** The countries of the regions collection as outlines: Germany, and Switzerland south of it. */
const Regions = (
  <>
    <RegionOutline id="germany" className={cn(motifSvg, "top-2 right-2 h-[124px] w-[104px] opacity-75")} />
    <RegionOutline id="switzerland" className={cn(motifSvg, "top-[124px] right-[58px] h-[38px] w-[72px] opacity-75")} />
  </>
)

const motifs: Record<string, ReactNode> = {
  geography: Globe,
  regions: Regions,
  mythology: (
    <>
      <Temple className={cn(motifSvg, "top-1.5 -right-3.5 h-[158px] w-[210px]")} />
      {Meander}
    </>
  ),
  chemistry: <PeriodicTable className={cn(motifSvg, "top-[18px] -right-1.5 h-[130px] w-[216px]")} />,
  space: <Orbits className={cn(motifSvg, "-top-1.5 -right-10 h-[204px] w-[240px]")} />,
  numbers: Numbers,
}

/** The temple of mythology, sized for a continue card. */
export function SmallTemple() {
  return (
    <span className="pointer-events-none absolute inset-0 text-primary">
      <Temple className={cn(motifSvg, "top-1 -right-[30px] h-28 w-[150px]")} />
      {Meander}
    </span>
  )
}

/**
 * Motifs for the groups of collections without maps (Greek gods, planets, moons, the periodic
 * table), drawn into a box the way a region's outline is: rows of the pack list and the group
 * cards of a collection. Lines keep their width however small the box is.
 */
const groupMotifs: Record<string, (props: MotifProps) => ReactNode> = {
  mythology: (props) => <Temple meander {...props} />,
  space: Orbits,
  chemistry: PeriodicTable,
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
