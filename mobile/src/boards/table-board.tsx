import { Canvas, DashPathEffect, matchFont, RoundedRect, Text } from "@shopify/react-native-skia"
import { Fragment, useMemo, type Ref } from "react"
import { PERIODIC_COLUMNS, PERIODIC_PLACEHOLDERS, periodicCell } from "@shared/periodic-table"
import { itemNumber, itemText, type LoadedPack } from "@/lib/content"
import { Pressable, useWindowDimensions } from "react-native"
import { useDerivedValue } from "react-native-reanimated"
import { m } from "@/paraglide/messages.js"
import { useColors, type Colors } from "~/ui/theme"
import { Pulse } from "./map-board"
import { markOf, pickable, type BoardProps, type Mark } from "./marks"
import { ZoomBoard, type Free, type View2D, type ZoomHandle } from "./zoom-board"

/** The lanthanides and actinides stand below, with a small gap instead of a whole row. */
const GAP = 0.3
const ROWS = 9 + GAP
const topOf = (row: number) => (row > 7 ? row - 2 + GAP : row - 1)

/** Upright the table is wider than the phone, a cell is as large as a finger needs it. */
const CELL = 58

/** Where the table lies when the phone is turned, so the task fits into its gap at the top. */
export function wideTable(free: Free) {
  const width = free.right - free.left
  const height = free.bottom - free.top
  const cell = Math.min(width / PERIODIC_COLUMNS, 64)
  const row = Math.min(height / ROWS, cell)
  return { cell, row, left: free.left + (width - cell * PERIODIC_COLUMNS) / 2, top: free.top + (height - row * ROWS) / 2 }
}

const cellsOf = (pack: LoadedPack) =>
  pack.dataset.items.flatMap((item) => {
    const number = itemNumber(item, "number")
    const cell = periodicCell(number)
    return cell ? [{ key: item.key, number, symbol: itemText(item, "symbol"), column: cell.column - 1, top: topOf(cell.row) }] : []
  })

const FILLS: Record<Exclude<Mark, "open">, [ground: keyof Colors, text: keyof Colors]> = {
  found: ["found", "text"],
  late: ["late", "text"],
  failed: ["failed", "text"],
  wrong: ["bad", "page"],
  revealed: ["bad", "page"],
  selected: ["accent", "onAccent"],
}

export function TableBoard({ pack, free, wide, handle, view, ...props }: BoardProps & { pack: LoadedPack; free: Free; wide: boolean; handle: Ref<ZoomHandle>; view: View2D }) {
  const colors = useColors()
  const { difficulty } = props
  const items = useMemo(() => new Set(props.items), [props.items])
  const cells = useMemo(() => cellsOf(pack), [pack])
  const size = wide ? wideTable(free) : { cell: CELL, row: CELL }
  const gap = wide ? 3 : 4
  const box = { width: size.cell - gap, height: size.row - gap, r: wide ? 8 : 14 }
  const large = useMemo(() => matchFont({ fontSize: wide ? 14 : 20, fontWeight: "600" }), [wide])
  const small = useMemo(() => matchFont({ fontSize: wide ? 8 : 11 }), [wide])

  return (
    <ZoomBoard
      width={size.cell * PERIODIC_COLUMNS}
      height={size.row * ROWS}
      free={free}
      start={wide ? "contain" : "left"}
      still={wide}
      label={m.table_label()}
      handle={handle}
      view={view}
      onMoved={props.onMoved}
      onTap={([x, y]) => {
        const hit = cells.find(({ column, top }) => x >= column * size.cell && x < (column + 1) * size.cell && y >= top * size.row && y < (top + 1) * size.row)
        if (hit && pickable(props).has(hit.key)) props.onPick(hit.key)
      }}
    >
      {() => (
        <>
          {PERIODIC_PLACEHOLDERS.map(({ row, column }) => (
            <RoundedRect key={row} x={(column - 1) * size.cell + 1} y={topOf(row) * size.row + 1} {...box} width={box.width - 2} height={box.height - 2} color={colors.border} style="stroke" strokeWidth={1}>
              <DashPathEffect intervals={[4, 4]} />
            </RoundedRect>
          ))}
          {cells.map(({ key, number, symbol, column, top }) => {
            const x = column * size.cell
            const y = top * size.row
            if (!items.has(key)) return <RoundedRect key={key} x={x} y={y} {...box} color={colors.landOff} />
            const mark = markOf(key, props)
            const [ground, text] = mark === "open" ? (["land", "text"] as const) : FILLS[mark]
            // Easy shows every symbol, normal the ones found, hard none.
            const named = difficulty === "easy" || (difficulty === "normal" && !["open", "selected", "wrong"].includes(mark)) || mark === "revealed"
            const count = String(number)
            const drawn = (
              <Fragment key={key}>
                <RoundedRect x={x} y={y} {...box} color={colors[ground]} />
                {named && (
                  <>
                    <Text font={small} text={count} x={x + (box.width - small.measureText(count).width) / 2} y={y + box.height * 0.3} color={colors[text]} opacity={0.7} />
                    <Text font={large} text={symbol} x={x + (box.width - large.measureText(symbol).width) / 2} y={y + box.height * 0.74} color={colors[text]} />
                  </>
                )}
              </Fragment>
            )
            return mark === "revealed" ? <Pulse key={key}>{drawn}</Pulse> : drawn
          })}
        </>
      )}
    </ZoomBoard>
  )
}

/** The whole table in small with a frame around what the board shows. A tap goes there. */
const MINI = 6.5

export function MiniTable({ pack, view, onGo }: { pack: LoadedPack; view: View2D; onGo: (point: [number, number]) => void }) {
  const colors = useColors()
  const window = useWindowDimensions()
  const cells = useMemo(() => cellsOf(pack), [pack])
  const items = useMemo(() => new Set(pack.keys), [pack.keys])
  const width = MINI * PERIODIC_COLUMNS
  const height = MINI * ROWS
  const ratio = MINI / CELL
  const from = useDerivedValue(() => Math.max(0, (-view.x.get() / view.scale.get()) * ratio))
  const wide = useDerivedValue(() => Math.min(width, ((window.width - view.x.get()) / view.scale.get()) * ratio) - from.get())
  return (
    <Pressable onPress={({ nativeEvent }) => onGo([nativeEvent.locationX / ratio, nativeEvent.locationY / ratio])} accessible={false} hitSlop={8}>
      <Canvas style={{ width, height }} pointerEvents="none">
        {cells.map(({ key, column, top }) => (
          <RoundedRect key={key} x={column * MINI} y={top * MINI} width={MINI - 1} height={MINI - 1} r={1.5} color={items.has(key) ? colors.accentText : colors.border} />
        ))}
        <RoundedRect x={from} y={0} width={wide} height={height} r={4} color={colors.text} style="stroke" strokeWidth={2} />
      </Canvas>
    </Pressable>
  )
}
