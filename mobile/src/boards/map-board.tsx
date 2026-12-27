import { Circle, Group, Line, matchFont, Path, Skia, Text, vec } from "@shopify/react-native-skia"
import { useEffect, useMemo, type Ref } from "react"
import { Easing, useDerivedValue, useSharedValue, withRepeat, withTiming, type SharedValue } from "react-native-reanimated"
import { hitTest, type MapShape, type PreparedMap } from "@/lib/map/geometry"
import { m } from "@/paraglide/messages.js"
import { useColors, type Colors } from "~/ui/theme"
import { markOf, pickable, type BoardProps, type Mark } from "./marks"
import { ZoomBoard, type Free, type View2D, type ZoomHandle } from "./zoom-board"

const FILLS: Record<Mark, keyof Colors> = { open: "land", found: "found", late: "late", failed: "failed", wrong: "bad", revealed: "bad", selected: "accent" }

const DOT = 6
const label = matchFont({ fontSize: 12, fontWeight: "600" })

export function MapBoard({ map, free, handle, view, ...props }: BoardProps & { map: PreparedMap; free: Free; handle: Ref<ZoomHandle>; view: View2D }) {
  const colors = useColors()
  const { difficulty, state, nameOf, onPick } = props
  const items = useMemo(() => new Set(props.items), [props.items])
  const own = map.shapes.filter(({ key }) => items.has(key))
  const marks = own.map((shape) => ({ shape, mark: markOf(shape.key, props) }))
  const marked = marks.filter(({ mark }) => mark !== "open")
  const others = useMemo(() => map.background + outlines(map.shapes.filter(({ key }) => !items.has(key))), [map, items])
  const land = useMemo(() => outlines(map.shapes.filter(({ key }) => items.has(key))), [map, items])

  return (
    <ZoomBoard
      width={map.width}
      height={map.height}
      free={free}
      label={m.map_label()}
      handle={handle}
      view={view}
      onMoved={props.onMoved}
      onTap={(point, scale, screen) => {
        const hit = hitTest(map, point, scale, pickable(props))
        if (hit.kind === "hit") onPick(hit.key)
        else if (hit.kind === "zoom" && handle && typeof handle === "object") handle.current?.zoomAt(screen.x, screen.y, 3)
      }}
    >
      {(scale) => (
        <>
          <Shape d={others} color={colors.landOff} />
          <Shape d={land} color={colors.land} />
          {marked.map(({ shape, mark }) =>
            mark === "revealed" ? <Pulse key={shape.key}>{<Shape d={shape.d} color={colors.bad} />}</Pulse> : <Shape key={shape.key} d={shape.d} color={colors[FILLS[mark]]} />,
          )}
          <Border d={others + land} color={colors.border} scale={scale} />
          <Dots marks={marks} scale={scale} colors={colors} />
          {marks
            .filter(({ mark }) => mark === "wrong" || mark === "failed")
            .map(({ shape }) => shape.label && <Cross key={shape.key} at={shape.label} scale={scale} color={colors.text} />)}
          {difficulty === "easy" &&
            own.map((shape) => shape.label && state.results[shape.key] !== undefined && shape.key !== props.target && <Name key={shape.key} at={shape.label} name={nameOf(shape.key)} below={shape.marker} scale={scale} colors={colors} />)}
        </>
      )}
    </ZoomBoard>
  )
}

const outlines = (shapes: MapShape[]) => shapes.map(({ d }) => d).join("")

const parse = (d: string) => Skia.Path.MakeFromSVGString(d)

function Shape({ d, color }: { d: string; color: string }) {
  const path = useMemo(() => parse(d), [d])
  return path && <Path path={path} color={color} />
}

/** Stays one hair wide however far the map is zoomed. */
function Border({ d, color, scale }: { d: string; color: string; scale: SharedValue<number> }) {
  const path = useMemo(() => parse(d), [d])
  const width = useDerivedValue(() => 0.8 / scale.get())
  return path && <Path path={path} color={color} style="stroke" strokeJoin="round" strokeWidth={width} />
}

/** Countries too small to tap, and cities. */
function Dots({ marks, scale, colors }: { marks: { shape: MapShape; mark: Mark }[]; scale: SharedValue<number>; colors: Colors }) {
  const radius = useDerivedValue(() => DOT / scale.get())
  const width = useDerivedValue(() => 1.5 / scale.get())
  return marks
    .filter(({ shape }) => shape.marker && shape.label)
    .map(({ shape, mark }) => {
      const [x, y] = shape.label!
      return (
        <Group key={shape.key}>
          <Circle cx={x} cy={y} r={radius} color={mark === "open" ? colors.muted : colors[FILLS[mark]]} />
          <Circle cx={x} cy={y} r={radius} color={colors.sea} style="stroke" strokeWidth={width} />
        </Group>
      )
    })
}

/** Blinks until it is tapped. */
export function Pulse({ children }: { children: React.ReactNode }) {
  const opacity = useSharedValue(1)
  useEffect(() => {
    opacity.set(withRepeat(withTiming(0.45, { duration: 600, easing: Easing.inOut(Easing.quad) }), -1, true))
  }, [opacity])
  return <Group opacity={opacity}>{children}</Group>
}

/** What stays as large on the screen while the map is zoomed. */
function Fixed({ at: [x, y], scale, children }: { at: [number, number]; scale: SharedValue<number>; children: React.ReactNode }) {
  const inverse = useDerivedValue(() => [{ scale: 1 / scale.get() }])
  return (
    <Group transform={[{ translateX: x }, { translateY: y }]}>
      <Group transform={inverse}>{children}</Group>
    </Group>
  )
}

function Cross({ at, scale, color }: { at: [number, number]; scale: SharedValue<number>; color: string }) {
  return (
    <Fixed at={at} scale={scale}>
      <Line p1={vec(-4, -4)} p2={vec(4, 4)} color={color} strokeWidth={2} strokeCap="round" />
      <Line p1={vec(4, -4)} p2={vec(-4, 4)} color={color} strokeWidth={2} strokeCap="round" />
    </Fixed>
  )
}

function Name({ at, name, below, scale, colors }: { at: [number, number]; name: string; below: boolean; scale: SharedValue<number>; colors: Colors }) {
  const x = -label.measureText(name).width / 2
  const y = below ? 20 : 4
  return (
    <Fixed at={at} scale={scale}>
      <Text font={label} text={name} x={x} y={y} color={colors.sea} style="stroke" strokeWidth={3} strokeJoin="round" />
      <Text font={label} text={name} x={x} y={y} color={colors.text} />
    </Fixed>
  )
}
