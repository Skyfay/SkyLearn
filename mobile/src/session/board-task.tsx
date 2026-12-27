import { StatusBar } from "expo-status-bar"
import { useRef, useState } from "react"
import { StyleSheet, useWindowDimensions, View } from "react-native"
import { useSharedValue } from "react-native-reanimated"
import { useSafeAreaInsets } from "react-native-safe-area-context"
import type { Difficulty } from "@shared/exercises/registry"
import { MAP_ATTEMPTS } from "@shared/learning/rating"
import { exerciseQuestion } from "@/components/learn/labels"
import { itemText, pictureProperty, type ContentExercise, type LoadedPack } from "@/lib/content"
import type { MapState } from "@/lib/learning/use-learning-session"
import { useMap } from "@/lib/map/use-map"
import { m } from "@/paraglide/messages.js"
import { MapBoard } from "~/boards/map-board"
import { useFlash } from "~/boards/marks"
import { MiniTable, TableBoard, wideTable } from "~/boards/table-board"
import type { ZoomHandle } from "~/boards/zoom-board"
import { answered, Button, Floating, icons, Picture, Progress, RoundButton, styles, tap, Txt } from "~/ui"
import { useColors } from "~/ui/theme"

const HEAD = 44
const MARGIN = 12
/** The height of the card at the bottom before it is measured. */
const TASK = 164

export function BoardTask({
  pack,
  exercise,
  target,
  table,
  state,
  difficulty,
  progress,
  onPick,
  onMoved,
  onQuit,
}: {
  pack: LoadedPack
  exercise: ContentExercise
  target: string
  /** The periodic table instead of a map. */
  table: boolean
  state: MapState
  difficulty: Difficulty
  progress: { done: number; total: number }
  onPick: (key: string) => void
  onMoved: () => void
  onQuit: () => void
}) {
  const colors = useColors()
  const insets = useSafeAreaInsets()
  const window = useWindowDimensions()
  const board = useRef<ZoomHandle>(null)
  const view = { x: useSharedValue(0), y: useSharedValue(0), scale: useSharedValue(1) }
  const [taskHeight, setTaskHeight] = useState(TASK)
  // A new pick or a new task ends a choice that was not confirmed.
  const moment = `${target} ${state.pickId}`
  const [choice, setChoice] = useState<{ key: string; moment: string } | null>(null)
  const selected = choice?.moment === moment ? choice.key : null
  const { map } = useMap(table ? undefined : String(exercise.modules.find(({ type }) => type === "map-tap")?.config.map ?? ""))
  const nameOf = (key: string) => itemText(pack.items.get(key), "name")
  const { flash, hint } = useFlash(state, target, difficulty, nameOf, table ? m.table_was_here : m.map_was_here)

  const wide = table && window.width > window.height
  const left = MAP_ATTEMPTS - state.misses.length
  const top = Math.max(insets.top, 16)

  const answer = (key: string) => {
    answered(key === target)
    onPick(key)
  }
  const pick = (key: string) => {
    if (state.revealed || key === selected) return answer(key)
    tap()
    setChoice({ key, moment })
  }

  const side = Math.max(insets.left, insets.right, MARGIN)
  const free = wide
    ? { left: side, right: window.width - side, top: MARGIN, bottom: window.height - Math.max(insets.bottom, MARGIN) }
    : { left: 0, right: window.width, top: top + HEAD + MARGIN, bottom: window.height - taskHeight - MARGIN * 2 }
  const shared = { items: pack.keys, target, state, difficulty, selected, flash, nameOf, view, onPick: pick, onMoved }

  const byName = exercise.prompt === "name"
  const drawn = pack.dataset.properties[exercise.prompt]?.type === "image"
  const picture = byName ? pictureProperty(pack.dataset) : drawn ? exercise.prompt : undefined
  const path = picture && itemText(pack.items.get(target), picture)

  return (
    <View style={{ flex: 1, backgroundColor: table ? colors.page : colors.sea }}>
      {table ? <TableBoard {...shared} pack={pack} free={free} wide={wide} handle={board} /> : map && <MapBoard {...shared} map={map} free={free} handle={board} />}

      {wide && <StatusBar hidden />}
      {wide ? (
        <WideTask free={free} title={itemText(pack.items.get(target), exercise.prompt)} line={hint ?? `${m.app_position(progress)} · ${m.map_tries_left({ count: left })}`} ready={!!selected} onConfirm={() => selected && answer(selected)} onQuit={onQuit} />
      ) : (
        <>
          <View pointerEvents="box-none" style={[local.head, { top }]}>
            <RoundButton icon={icons.close} label={m.session_quit_label()} onPress={onQuit} />
            <Floating style={[styles.row, local.progress]}>
              <Progress part={progress.total ? progress.done / progress.total : 0} style={{ flex: 1 }} />
              <Txt kind="label" style={local.count}>
                {progress.done}/{progress.total}
              </Txt>
            </Floating>
            <RoundButton icon={icons.whole} label={m.map_zoom_reset()} onPress={() => board.current?.whole()} />
          </View>
          {hint && (
            <View key={state.pickId} accessibilityLiveRegion="polite" pointerEvents="none" style={[local.hint, { top: top + HEAD + MARGIN }]}>
              <Floating style={local.hintCard}>
                <Txt kind="label">{hint}</Txt>
              </Floating>
            </View>
          )}
          <View
            style={[local.task, { bottom: Math.max(insets.bottom - 8, MARGIN) }]}
            onLayout={({ nativeEvent }) => setTaskHeight(Math.round(nativeEvent.layout.height + Math.max(insets.bottom - 8, MARGIN) - MARGIN))}
          >
            <Floating style={[styles.column, local.taskCard]}>
              <View style={[styles.row, { gap: 14, paddingHorizontal: 6 }]}>
                {path && <Picture path={path} label={m.app_flag_shown()} style={drawn ? local.flagLarge : local.flag} />}
                <View style={{ flex: 1, gap: 2 }}>
                  <Txt kind="label" color="muted" lines={2}>
                    {byName && !table ? m.map_find() : exerciseQuestion(exercise.id)}
                  </Txt>
                  {!drawn && (
                    <Txt heading lines={2} fit style={local.name}>
                      {itemText(pack.items.get(target), exercise.prompt)}
                    </Txt>
                  )}
                  {table && <Tries left={left} />}
                </View>
                {table ? <MiniTable pack={pack} view={view} onGo={(point) => board.current?.center(point)} /> : <Tries left={left} />}
              </View>
              <Button title={m.map_confirm()} disabled={!selected} onPress={() => selected && answer(selected)} />
              {map?.attribution && (
                <Txt color="muted" style={local.credit}>
                  {map.attribution}
                </Txt>
              )}
            </Floating>
          </View>
        </>
      )}
    </View>
  )
}

function Tries({ left }: { left: number }) {
  const colors = useColors()
  return (
    <View accessible accessibilityLabel={m.map_tries_left({ count: left })} style={{ flexDirection: "row", gap: 6 }}>
      {Array.from({ length: MAP_ATTEMPTS }, (_, i) => (
        <View key={i} style={[local.dot, i < left ? { backgroundColor: colors.accentText } : { borderWidth: 2, borderColor: colors.muted }]} />
      ))}
    </View>
  )
}

/** The task in the gap the table has above its metals. */
function WideTask({ free, title, line, ready, onConfirm, onQuit }: { free: Parameters<typeof wideTable>[0]; title: string; line: string; ready: boolean; onConfirm: () => void; onQuit: () => void }) {
  const { cell, row, left, top } = wideTable(free)
  return (
    <View style={[styles.row, { position: "absolute", left: left + cell * 2 + 8, width: cell * 10 - 20, top, height: row * 3 - 4, gap: 12 }]}>
      <RoundButton icon={icons.close} label={m.session_quit_label()} onPress={onQuit} />
      <View style={{ flex: 1 }}>
        <Txt kind="question" heading lines={1} fit>
          {title}
        </Txt>
        <Txt kind="small" color="muted" lines={2}>
          {line}
        </Txt>
      </View>
      <Button icon={icons.check} label={m.map_confirm()} disabled={!ready} onPress={onConfirm} />
    </View>
  )
}

const local = StyleSheet.create({
  head: { position: "absolute", left: 16, right: 16, flexDirection: "row", gap: 10 },
  progress: { flex: 1, height: HEAD, borderRadius: HEAD / 2, paddingHorizontal: 16, gap: 12 },
  count: { fontWeight: "600", fontSize: 14, fontVariant: ["tabular-nums"] },
  hint: { position: "absolute", left: 16, right: 16, alignItems: "center" },
  hintCard: { borderRadius: 20, paddingHorizontal: 16, paddingVertical: 10 },
  task: { position: "absolute", left: MARGIN, right: MARGIN },
  taskCard: { borderRadius: 36, padding: 16, paddingTop: 18, gap: 16 },
  name: { fontSize: 28, lineHeight: 33, fontWeight: "700" },
  flag: { width: 56, height: 42, borderRadius: 8 },
  flagLarge: { width: 88, height: 66, borderRadius: 10 },
  dot: { width: 12, height: 12, borderRadius: 6 },
  credit: { fontSize: 10, lineHeight: 12, textAlign: "center", marginTop: -6 },
})
