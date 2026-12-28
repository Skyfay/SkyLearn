import { useEffect, useMemo, useRef, useState } from "react"
import { select } from "d3-selection"
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom"
import { CheckIcon, MaximizeIcon, MinusIcon, PlusIcon } from "lucide-react"
import type { Difficulty } from "@shared/exercises/registry"
import { Button } from "@/components/ui/button"
import { hitTest, type PreparedMap } from "@/lib/map/geometry"
import { Flag } from "@/components/learn/flag"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// The map of a map-tap task: countries to tap, zoom and pan with wheel, drag or two fingers.
// A mouse click answers at once; on a touch screen the first tap marks a country and a second tap
// (or the button) confirms it, so a slip of the finger does not count as a mistake. After the
// third miss the country asked for stays marked and is the only one that can be picked: one click
// or tap on it moves on.

export type ShapeState = "open" | "found" | "late" | "failed" | "wrong" | "revealed" | "selected" | "off"

export interface MapBoardProps {
  map: PreparedMap
  /** Countries of the pack; everything else is background. */
  items: readonly string[]
  /** The country asked for now. */
  target: string | null
  /** How each country asked so far ended: try that found it (1–3), 0 not found. */
  results: Record<string, number>
  difficulty: Difficulty
  /** The last wrong pick, flashed once per `pickId`. */
  wrong: string | null
  /** The country missed three times, marked until it is picked. */
  revealed: string | null
  /** The last country of the session, shown with its result (also on hard) until the summary. */
  last?: string | null
  pickId: number
  /** Names for labels and the "that is ..." hint. */
  nameOf: (key: string) => string
  /** Flag image of a country, shown next to the prompt that follows the mouse. */
  flagOf?: (key: string) => string | undefined
  /** Text of the prompt next to the mouse when it is not the name (a capital); "" shows only the flag. */
  promptOf?: (key: string) => string
  onPick: (key: string) => void
  onZoomEnd: () => void
}

const MAX_ZOOM = 40

/** Half the size of the cross on a wrong country, and the room it needs around it, in screen pixels. */
const CROSS_PX = 4.5
const CROSS_ROOM_PX = 9
/** How far above the name the cross sits where the country is named (easy). */
const CROSS_LIFT_PX = 14

export function MapBoard(props: MapBoardProps) {
  const { map, items, target, results, difficulty } = props
  const svgRef = useRef<SVGSVGElement>(null)
  const groupRef = useRef<SVGGElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null)
  const [transform, setTransform] = useState<ZoomTransform>(zoomIdentity)
  const [selected, setSelected] = useState<string | null>(null)
  const [flash, setFlash] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  const [cursorShown, setCursorShown] = useState(false)
  const pointerType = useRef("mouse")
  const hoverFrame = useRef(0)
  const latest = useRef(props)
  latest.current = props

  const itemSet = useMemo(() => new Set(items), [items])

  // Done countries and what can be picked. Easy takes found (and failed) countries off the map;
  // the country asked now always stays pickable (a missed one comes back in learn sessions).
  const done = useMemo(() => {
    const out = new Map<string, number>()
    for (const [key, attempt] of Object.entries(results)) if (key !== target) out.set(key, attempt)
    return out
  }, [results, target])
  const revealed = props.revealed
  const pickable = useMemo(() => {
    if (revealed) return new Set([revealed])
    const out = new Set(items)
    if (difficulty === "easy") for (const key of done.keys()) out.delete(key)
    return out
  }, [items, done, difficulty, revealed])
  const pickableRef = useRef(pickable)
  pickableRef.current = pickable

  // A new task clears the selection.
  useEffect(() => setSelected(null), [target])
  useEffect(() => () => cancelAnimationFrame(hoverFrame.current), [])

  // Flash the last wrong pick once per pick; the hint names it, or the country to pick now.
  useEffect(() => {
    // A new pick ends the flash of the one before, also when it comes before the flash is over
    // (the timer of that pick is cleared with this effect).
    if (!props.wrong && !props.revealed) {
      setFlash(null)
      setHint(props.last ? m.map_that_is({ name: props.nameOf(props.last) }) : null)
      return
    }
    setFlash(props.revealed ? null : props.wrong)
    setHint(
      props.revealed
        ? m.map_was_here({ name: props.nameOf(props.revealed) })
        : props.wrong && difficulty !== "hard"
          ? m.map_that_is({ name: props.nameOf(props.wrong) })
          : null,
    )
    const timer = setTimeout(() => setFlash(null), 900)
    return () => clearTimeout(timer)
    // Only a new pick replays it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.pickId])

  // The visible area in map units: the SVG keeps the map's proportions (meet), so a tall phone
  // screen shows sea above and below. There the map starts zoomed in to fill the height
  // (`minZoom`) and pans sideways; on wider screens the whole map fits.
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)
  useEffect(() => {
    const svg = svgRef.current!
    const observer = new ResizeObserver(() => {
      if (svg.clientWidth && svg.clientHeight) setBox({ width: svg.clientWidth, height: svg.clientHeight })
    })
    observer.observe(svg)
    return () => observer.disconnect()
  }, [])
  const view = useMemo(() => {
    if (!box) return null
    const pxPerUnit = Math.min(box.width / map.width, box.height / map.height)
    const w = box.width / pxPerUnit
    const h = box.height / pxPerUnit
    const extent: [[number, number], [number, number]] = [
      [(map.width - w) / 2, (map.height - h) / 2],
      [(map.width + w) / 2, (map.height + h) / 2],
    ]
    const minZoom = Math.max(w / map.width, h / map.height)
    const center = (k: number) => zoomIdentity.translate(map.width / 2, map.height / 2).scale(k).translate(-map.width / 2, -map.height / 2)
    return { pxPerUnit, extent, minZoom, initial: center(minZoom) }
  }, [box, map.width, map.height])
  const viewRef = useRef(view)
  viewRef.current = view

  // Zoom and pan (d3-zoom); the double-tap zoom is off, a second tap confirms instead.
  useEffect(() => {
    if (!view) return
    const svg = svgRef.current!
    const behavior = d3zoom<SVGSVGElement, unknown>()
      .extent(view.extent)
      .scaleExtent([view.minZoom, view.minZoom * MAX_ZOOM])
      .translateExtent([
        [0, 0],
        [map.width, map.height],
      ])
      .clickDistance(6)
      .on("zoom", (event: { transform: ZoomTransform }) => {
        groupRef.current?.setAttribute("transform", event.transform.toString())
        setTransform(event.transform)
      })
      .on("end", () => latest.current.onZoomEnd())
    zoomRef.current = behavior
    const selection = select(svg)
    selection.call(behavior).on("dblclick.zoom", null)
    behavior.transform(selection, view.initial)
    return () => {
      selection.on(".zoom", null)
    }
  }, [map, view])

  const zoomBy = (factor: number, point?: [number, number]) => {
    const svg = svgRef.current
    if (!svg || !zoomRef.current) return
    zoomRef.current.scaleBy(select(svg), factor, point)
  }
  const reset = () => {
    const svg = svgRef.current
    if (svg && zoomRef.current && viewRef.current) zoomRef.current.transform(select(svg), viewRef.current.initial)
  }

  const answer = (key: string) => {
    setSelected(null)
    latest.current.onPick(key)
  }

  // What lies under a screen point, with the same rules as a click: dots before the land below them.
  const hitAt = (clientX: number, clientY: number) => {
    const ctm = svgRef.current?.getScreenCTM()
    if (!ctm) return null
    const local = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse())
    const point = transform.invert([local.x, local.y])
    const scale = transform.k * (viewRef.current?.pxPerUnit ?? 1)
    return { local, result: hitTest(map, point, scale, pickableRef.current) }
  }

  // The prompt next to the mouse, so a fast player never looks away from the map. It sits below
  // right of the pointer and flips to the other side near the edges. Moved without a re-render.
  const placeCursor = (clientX: number, clientY: number) => {
    const frame = frameRef.current?.getBoundingClientRect()
    const label = cursorRef.current
    if (!frame || !label) return
    const gap = 16
    let x = clientX - frame.left + gap
    let y = clientY - frame.top + gap
    if (x + label.offsetWidth > frame.width - 8) x -= label.offsetWidth + 2 * gap
    if (y + label.offsetHeight > frame.height - 8) y -= label.offsetHeight + 2 * gap
    label.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  }

  // Hover follows the hit test instead of CSS :hover, so a microstate's dot wins over the country
  // drawn beneath it (the dots ignore pointer events). Mouse only, once per frame.
  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.pointerType !== "mouse") return
    const { clientX, clientY, buttons } = event
    cancelAnimationFrame(hoverFrame.current)
    hoverFrame.current = requestAnimationFrame(() => {
      const hit = buttons === 0 ? hitAt(clientX, clientY) : null
      setHovered(hit?.result.kind === "hit" ? hit.result.key : null)
      setCursorShown(buttons === 0)
      placeCursor(clientX, clientY)
    })
  }
  const onPointerLeave = () => {
    cancelAnimationFrame(hoverFrame.current)
    setHovered(null)
    setCursorShown(false)
  }

  const onClick = (event: React.MouseEvent<SVGSVGElement>) => {
    if (!latest.current.target) return
    const hit = hitAt(event.clientX, event.clientY)
    if (!hit) return
    const { local, result } = hit
    if (result.kind === "zoom") {
      zoomBy(3, [local.x, local.y])
      return
    }
    if (result.kind !== "hit") return
    // A second tap guards against slips; the marked country after three misses needs only one.
    if (pointerType.current === "touch" && !latest.current.revealed && selected !== result.key) {
      setSelected(result.key)
      return
    }
    answer(result.key)
  }

  const stateOf = (key: string): ShapeState => {
    if (!itemSet.has(key)) return "off"
    if (revealed === key) return "revealed"
    if (flash === key) return "wrong"
    if (selected === key) return "selected"
    const attempt = done.get(key)
    if (attempt === undefined || (difficulty === "hard" && key !== props.last)) return "open"
    return attempt === 1 ? "found" : attempt === 0 ? "failed" : "late"
  }

  const fill: Record<ShapeState, string> = {
    open: "fill-map-land",
    off: "fill-map-land-muted",
    found: "fill-success/55",
    late: "fill-warning/55",
    failed: "fill-destructive/45",
    wrong: "fill-destructive/70",
    revealed: "fill-destructive animate-pulse",
    selected: "fill-primary/70",
  }

  const hoverOf = (key: string, state: ShapeState) => state === "open" && key === hovered && pickable.has(key) && target !== null

  const unit = 1 / (view?.pxPerUnit ?? 1)
  const labels = difficulty === "easy" ? [...done.keys()] : []

  return (
    <div className="flex w-full flex-col gap-2.5">
      <div
        className="relative mx-auto h-[calc(100svh-200px)] min-h-[320px] w-full overflow-hidden rounded-[20px] border bg-map-sea shadow-card md:aspect-(--map-aspect) md:h-auto md:w-[min(100%,calc((100svh-230px)*var(--map-aspect)))]"
        style={{ "--map-aspect": map.width / map.height } as React.CSSProperties}
        data-testid="map"
        ref={frameRef}
      >
        <svg
          ref={svgRef}
          viewBox={`0 0 ${map.width} ${map.height}`}
          className="absolute inset-0 block size-full cursor-pointer touch-none select-none"
          role="img"
          aria-label={m.map_label()}
          onPointerDown={(event) => {
            pointerType.current = event.pointerType
          }}
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
          onClick={onClick}
        >
          <g ref={groupRef}>
            <path d={map.background} className="fill-map-land-muted stroke-map-border" strokeWidth={0.6} vectorEffect="non-scaling-stroke" />
            {map.shapes.map((shape) => {
              const state = stateOf(shape.key)
              return (
                <path
                  key={shape.key}
                  d={shape.d}
                  data-key={itemSet.has(shape.key) ? shape.key : undefined}
                  data-state={state}
                  data-x={shape.label ? shape.label[0].toFixed(2) : undefined}
                  data-y={shape.label ? shape.label[1].toFixed(2) : undefined}
                  data-hover={hoverOf(shape.key, state) || undefined}
                  className={cn("stroke-map-border transition-[fill] duration-150", hoverOf(shape.key, state) ? "fill-brand-line" : fill[state])}
                  strokeWidth={0.8}
                  vectorEffect="non-scaling-stroke"
                />
              )
            })}
          </g>
          {/* Dots and labels keep their screen size, so they are drawn outside the zoomed group. */}
          <g className="pointer-events-none">
            {map.shapes
              .filter((shape) => shape.marker && shape.label && itemSet.has(shape.key))
              .map((shape) => {
                const [x, y] = transform.apply(shape.label!)
                const state = stateOf(shape.key)
                return (
                  <circle
                    key={shape.key}
                    data-marker={shape.key}
                    data-state={state}
                    cx={x}
                    cy={y}
                    r={6 * unit}
                    data-hover={hoverOf(shape.key, state) || undefined}
                    className={cn("stroke-map-border", hoverOf(shape.key, state) ? "fill-brand-line" : fill[state])}
                    strokeWidth={1.5 * unit}
                  />
                )
              })}
            {/* A cross on what is red, wherever the country has room for it. It follows the fill, so it says no more. */}
            {map.shapes.map((shape) => {
              const state = stateOf(shape.key)
              if ((state !== "wrong" && state !== "failed") || !shape.label) return null
              const lift = !shape.marker && labels.includes(shape.key) ? CROSS_LIFT_PX : 0
              if (!shape.marker && shape.clearance * transform.k < (CROSS_ROOM_PX + lift) * unit) return null
              const [x, y] = transform.apply(shape.label)
              const r = (shape.marker ? 2.5 : CROSS_PX) * unit
              return (
                <path
                  key={shape.key}
                  data-cross={shape.key}
                  aria-hidden="true"
                  d={`M${x - r} ${y - lift * unit - r}l${2 * r} ${2 * r}m0 ${-2 * r}l${-2 * r} ${2 * r}`}
                  className="fill-none stroke-foreground"
                  strokeWidth={(shape.marker ? 1.5 : 2.25) * unit}
                  strokeLinecap="round"
                />
              )
            })}
            {labels.map((key) => {
              const shape = map.byKey.get(key)
              if (!shape?.label) return null
              const [x, y] = transform.apply(shape.label)
              return (
                <text
                  key={key}
                  x={x}
                  y={y + (shape.marker ? 16 * unit : 4 * unit)}
                  textAnchor="middle"
                  className="fill-foreground stroke-map-sea font-sans font-medium [paint-order:stroke]"
                  style={{ fontSize: 11 * unit, strokeWidth: 3 * unit }}
                >
                  {props.nameOf(key)}
                </text>
              )
            })}
          </g>
        </svg>
        {target && (
          <div
            ref={cursorRef}
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute top-0 left-0 flex items-center gap-2 rounded-[12px] border bg-card/95 py-1 pr-1 pl-3 text-[13px] whitespace-nowrap text-muted-foreground shadow-card transition-opacity duration-100",
              cursorShown ? "opacity-100" : "opacity-0",
            )}
            data-testid="map-cursor"
            data-shown={cursorShown}
          >
            <span>
              {m.map_cursor_prompt()} <span className="font-semibold text-foreground">{props.promptOf ? props.promptOf(target) : props.nameOf(target)}</span>
            </span>
            {props.flagOf?.(target) && <Flag src={props.flagOf(target)!} label="" className="h-5 rounded-[5px]" />}
          </div>
        )}
        <div className="absolute top-3 right-3 flex flex-col gap-1.5">
          <MapButton label={m.map_zoom_in()} onClick={() => zoomBy(1.6)}>
            <PlusIcon aria-hidden="true" />
          </MapButton>
          <MapButton label={m.map_zoom_out()} onClick={() => zoomBy(1 / 1.6)}>
            <MinusIcon aria-hidden="true" />
          </MapButton>
          <MapButton label={m.map_zoom_reset()} onClick={reset}>
            <MaximizeIcon aria-hidden="true" />
          </MapButton>
        </div>
        {selected && (
          <Button className="absolute inset-x-3 bottom-3 h-12 rounded-[14px] text-base font-semibold shadow-card" onClick={() => answer(selected)} data-testid="map-confirm">
            <CheckIcon aria-hidden="true" />
            {m.map_confirm()}
          </Button>
        )}
        {map.attribution && (
          <p className="pointer-events-none absolute bottom-1.5 left-2.5 font-mono text-[10px] text-muted-foreground-2" data-testid="map-attribution">
            {map.attribution}
          </p>
        )}
        {hint && (
          <p key={props.pickId} role="status" className="pointer-events-none absolute top-3 left-3 rounded-[10px] border bg-card/90 px-3 py-1.5 text-[13px] text-muted-foreground shadow-card" data-testid="map-hint">
            {hint}
          </p>
        )}
      </div>
    </div>
  )
}

function MapButton(props: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      onClick={props.onClick}
      className="inline-flex size-11 items-center justify-center rounded-[10px] border bg-card/90 text-muted-foreground shadow-card hover:text-foreground md:size-9 [&_svg]:size-4"
    >
      {props.children}
    </button>
  )
}
