import { useEffect, useMemo, useRef, useState } from "react"
import type { ProgressLevel } from "@shared/learning/fsrs"
import { hitTest, type PreparedMap } from "@/lib/map/geometry"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// The map of a map pack on the statistics page: the same file and projection as the map-tap
// exercise, without zoom. The pack's countries are filled with their progress level, tiny ones
// are dots; a tap picks a country with the exercise's hit test (dots first, then the land, then
// the nearest coast).

export const levelFill: Record<ProgressLevel, string> = {
  new: "fill-level-new",
  learning: "fill-level-learning",
  consolidated: "fill-level-consolidated",
  mastered: "fill-level-mastered",
}

/** The same levels in tones of the accent only, as the public profile shows them. */
export const brandFill: Record<ProgressLevel, string> = {
  new: "fill-map-land",
  learning: "fill-primary/30",
  consolidated: "fill-primary/60",
  mastered: "fill-primary",
}

/** Dot radius on screen, in pixels. */
const DOT_PX = 4.5

export function ProgressMap(props: {
  map: PreparedMap
  levels: Map<string, ProgressLevel>
  selected: string | null
  onSelect: (key: string) => void
  nameOf: (key: string) => string
  /** Fill per level; the statistics colours unless given. */
  fills?: Record<ProgressLevel, string>
  label?: string
}) {
  const { map, levels, selected } = props
  const fills = props.fills ?? levelFill
  const svgRef = useRef<SVGSVGElement>(null)
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const svg = svgRef.current!
    const observer = new ResizeObserver(() => setWidth(svg.clientWidth))
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])
  const pickable = useMemo(() => new Set(levels.keys()), [levels])
  // Map units per screen pixel.
  const unit = width ? map.width / width : 1

  const onClick = (event: React.MouseEvent<SVGSVGElement>) => {
    const svg = svgRef.current
    const ctm = svg?.getScreenCTM()
    if (!svg || !ctm) return
    const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(ctm.inverse())
    const result = hitTest(map, [local.x, local.y], 1 / unit, pickable)
    if (result.kind === "hit") props.onSelect(result.key)
  }

  const chosen = selected ? map.byKey.get(selected) : undefined
  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${map.width} ${map.height}`}
      className="block h-auto w-full cursor-pointer rounded-xl border bg-map-sea select-none"
      role="img"
      aria-label={props.label ?? m.stats_map_label()}
      onClick={onClick}
      data-testid="progress-map"
    >
      <path d={map.background} className="fill-map-land-muted stroke-map-border" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
      {map.shapes.map((shape) => {
        const level = levels.get(shape.key)
        return (
          <path
            key={shape.key}
            d={shape.d}
            data-key={shape.key}
            data-level={level}
            className={cn("stroke-map-border", level ? fills[level] : "fill-map-land-muted")}
            strokeWidth={0.6}
            vectorEffect="non-scaling-stroke"
          >
            {level && <title>{props.nameOf(shape.key)}</title>}
          </path>
        )
      })}
      {chosen && !chosen.marker && <path d={chosen.d} className="pointer-events-none fill-none stroke-foreground" strokeWidth={2.2} vectorEffect="non-scaling-stroke" />}
      {map.shapes
        .filter((shape) => shape.marker && shape.label && levels.has(shape.key))
        .map((shape) => (
          <circle
            key={shape.key}
            data-marker={shape.key}
            data-level={levels.get(shape.key)}
            cx={shape.label![0]}
            cy={shape.label![1]}
            r={DOT_PX * unit}
            className={cn(fills[levels.get(shape.key)!], shape.key === selected ? "stroke-foreground" : "stroke-map-sea")}
            strokeWidth={(shape.key === selected ? 2 : 1.2) * unit}
          >
            <title>{props.nameOf(shape.key)}</title>
          </circle>
        ))}
    </svg>
  )
}
