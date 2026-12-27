/** A drawing to pan and zoom with the fingers, the ground of the map and the periodic table. */
import { Canvas, Group } from "@shopify/react-native-skia"
import { useEffect, useImperativeHandle, type ReactNode, type Ref } from "react"
import { View } from "react-native"
import { GestureDetector, usePanGesture, usePinchGesture, useSimultaneousGestures, useTapGesture } from "react-native-gesture-handler"
import { cancelAnimation, useDerivedValue, withDecay, withTiming, type SharedValue } from "react-native-reanimated"
import { scheduleOnRN } from "react-native-worklets"

/** The part of the screen nothing floats over, from its top left corner. */
export interface Free {
  left: number
  top: number
  right: number
  bottom: number
}

export interface ZoomHandle {
  /** The whole drawing, or the start again if it is shown already. */
  whole(): void
  zoomAt(x: number, y: number, factor: number): void
  /** Brings a point of the drawing into the middle. */
  center(point: [number, number]): void
}

/** Where the drawing lies on the screen: a point of it is at `x + point * scale`. */
export interface View2D {
  x: SharedValue<number>
  y: SharedValue<number>
  scale: SharedValue<number>
}

const MAX_ZOOM = 40

/** Where the drawing lies along one axis: centered if it fits between the edges, else without a gap. */
function settle(at: number, size: number, from: number, to: number): number {
  "worklet"
  if (size <= to - from) return from + (to - from - size) / 2
  return Math.min(from, Math.max(to - size, at))
}

export function ZoomBoard({
  width,
  height,
  free,
  start = "cover",
  still = false,
  onTap,
  onMoved,
  handle,
  view: { x, y, scale },
  label,
  children,
}: {
  /** The size of the drawing in its own units. */
  width: number
  height: number
  free: Free
  /** Fills the free part at first from its middle or its left, or shows all of it. */
  start?: "cover" | "contain" | "left"
  /** Neither pans nor zooms. */
  still?: boolean
  /** A tap in units of the drawing, and how many points of the screen one unit is. */
  onTap: (point: [number, number], scale: number, screen: { x: number; y: number }) => void
  onMoved?: () => void
  handle?: Ref<ZoomHandle>
  /** Shared values of the caller that follow the drawing. */
  view: View2D
  label: string
  /** Gets the scale, for what keeps its size on the screen. */
  children: (scale: SharedValue<number>) => ReactNode
}) {
  const freeWidth = free.right - free.left
  const freeHeight = free.bottom - free.top
  const contain = Math.min(freeWidth / width, freeHeight / height)
  const first = start === "contain" ? contain : Math.max(freeWidth / width, freeHeight / height)
  const { left, top, right, bottom } = free

  const show = (next: number, animated: boolean) => {
    const middle = left + (freeWidth - width * next) / 2
    const to = [start === "left" ? Math.max(middle, left + 8) : middle, top + (freeHeight - height * next) / 2] as const
    cancelAnimation(x)
    cancelAnimation(y)
    scale.set(animated ? withTiming(next) : next)
    x.set(animated ? withTiming(to[0]) : to[0])
    y.set(animated ? withTiming(to[1]) : to[1])
  }

  // Another drawing, or the phone was turned.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => show(first, false), [width, height, left, top, right, bottom])

  useImperativeHandle(handle, () => ({
    whole: () => show(Math.abs(scale.get() - contain) < contain * 0.01 ? first : contain, true),
    center([px, py]) {
      const at = scale.get()
      x.set(withTiming(settle((left + right) / 2 - px * at, width * at, left, right)))
      y.set(withTiming(settle((top + bottom) / 2 - py * at, height * at, top, bottom)))
    },
    zoomAt(px, py, factor) {
      const next = Math.min(contain * MAX_ZOOM, scale.get() * factor)
      const ratio = next / scale.get()
      const to = [settle(px - (px - x.get()) * ratio, width * next, left, right), settle(py - (py - y.get()) * ratio, height * next, top, bottom)] as const
      scale.set(withTiming(next))
      x.set(withTiming(to[0]))
      y.set(withTiming(to[1]))
    },
  }))

  const moved = () => onMoved?.()
  const pan = usePanGesture({
    enabled: !still,
    averageTouches: true,
    onUpdate: (event) => {
      x.set(settle(x.get() + event.changeX, width * scale.get(), left, right))
      y.set(settle(y.get() + event.changeY, height * scale.get(), top, bottom))
    },
    onDeactivate: (event) => {
      const wide = width * scale.get() - (right - left)
      const high = height * scale.get() - (bottom - top)
      if (wide > 0) x.set(withDecay({ velocity: event.velocityX, clamp: [left - wide, left] }))
      if (high > 0) y.set(withDecay({ velocity: event.velocityY, clamp: [top - high, top] }))
      scheduleOnRN(moved)
    },
  })
  const pinch = usePinchGesture({
    enabled: !still,
    onUpdate: (event) => {
      const next = Math.min(contain * MAX_ZOOM, Math.max(contain, scale.get() * event.scaleChange))
      const ratio = next / scale.get()
      scale.set(next)
      x.set(settle(event.focalX - (event.focalX - x.get()) * ratio, width * next, left, right))
      y.set(settle(event.focalY - (event.focalY - y.get()) * ratio, height * next, top, bottom))
    },
    onDeactivate: () => scheduleOnRN(moved),
  })
  const tap = useTapGesture({
    maxDistance: 10,
    onActivate: (event) => {
      const at = scale.get()
      scheduleOnRN(onTap, [(event.x - x.get()) / at, (event.y - y.get()) / at], at, { x: event.x, y: event.y })
    },
  })
  const gesture = useSimultaneousGestures(pan, pinch, tap)
  const transform = useDerivedValue(() => [{ translateX: x.get() }, { translateY: y.get() }, { scale: scale.get() }])

  return (
    <GestureDetector gesture={gesture}>
      <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ flex: 1 }}>
        <Canvas style={{ flex: 1 }}>
          <Group transform={transform}>{children(scale)}</Group>
        </Canvas>
      </View>
    </GestureDetector>
  )
}
