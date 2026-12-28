import { useEffect, useMemo, useState } from "react"
import type { Difficulty } from "@shared/exercises/registry"
import { PERIODIC_COLUMNS, PERIODIC_PLACEHOLDERS, PERIODIC_ROWS, periodicCell, type TableCell } from "@shared/periodic-table"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { ScrollArea } from "@/components/ui/scroll-area"

// The periodic table of a table-tap task: one cell per element, placed by its atomic number.
// Elements outside the pack stay grey and cannot be tapped. Like the map, a wrong tap flashes and
// names the element (not in "hard"), and after the third miss the right cell blinks.

export interface TableItem {
  key: string
  number: number
  symbol: string
}

/** The cells of the table for the items given, by key. */
export function tableCells(items: readonly TableItem[]): Map<string, TableCell & TableItem> {
  const cells = new Map<string, TableCell & TableItem>()
  for (const item of items) {
    const cell = periodicCell(item.number)
    if (cell) cells.set(item.key, { ...cell, ...item })
  }
  return cells
}

/** The grid itself, shared with the statistics page: 18 columns, a gap row before the f-block. */
export function PeriodicGrid(props: { className?: string; children: React.ReactNode; label: string; /** Small cells: the placeholders show * and ** instead of their range. */ compact?: boolean }) {
  return (
    <ScrollArea orientation="horizontal" className="w-full" viewportClassName="pb-2.5" data-testid="periodic-table">
      <div
        role="group"
        aria-label={props.label}
        className={cn("grid min-w-[700px] gap-[3px]", props.className)}
        style={{
          gridTemplateColumns: `repeat(${PERIODIC_COLUMNS}, minmax(0, 1fr))`,
          gridTemplateRows: `repeat(7, auto) 10px repeat(${PERIODIC_ROWS - 8}, auto)`,
        }}
      >
        {PERIODIC_PLACEHOLDERS.map((placeholder) => (
          <span
            key={placeholder.from}
            aria-hidden="true"
            className="flex aspect-square items-center justify-center rounded-[6px] border border-dashed font-mono text-[9px] whitespace-nowrap text-muted-foreground-2 md:text-[10px]"
            style={{ gridRow: placeholder.row, gridColumn: placeholder.column }}
          >
            {props.compact ? (placeholder.from === 57 ? "*" : "**") : `${placeholder.from}–${placeholder.to}`}
          </span>
        ))}
        {props.children}
      </div>
    </ScrollArea>
  )
}

/** Where a cell sits, for screen readers: "Period 2, group 14" or "Period 6, lanthanides". */
export function cellLabel(cell: TableCell): string {
  if (cell.group !== null) return m.table_cell({ period: cell.period, group: cell.group })
  return cell.period === 6 ? m.table_cell_lanthanides() : m.table_cell_actinides()
}

type CellState = "open" | "found" | "late" | "failed" | "wrong" | "revealed"

export function TableBoard(props: {
  /** Every element of the dataset, so the whole table is drawn. */
  elements: readonly TableItem[]
  /** Items of the pack: the ones that can be tapped. */
  items: readonly string[]
  target: string
  /** Items asked so far and the try that found them (0: not found). */
  results: Record<string, number>
  difficulty: Difficulty
  wrong: string | null
  /** The element missed three times, marked until it is picked. */
  revealed: string | null
  /** The last element of the session, shown with its result (also on hard) until the summary. */
  last?: string | null
  pickId: number
  nameOf: (key: string) => string
  onPick: (key: string) => void
}) {
  const { difficulty } = props
  const cells = useMemo(() => [...tableCells(props.elements).values()], [props.elements])
  const pickable = useMemo(() => new Set(props.items), [props.items])
  const [flash, setFlash] = useState<string | null>(null)
  const [hint, setHint] = useState<string | null>(null)

  // Flash the last wrong pick once per pick. The element missed three times stays marked until it
  // is picked; every other cell does nothing until then.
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
        ? m.table_was_here({ name: props.nameOf(props.revealed) })
        : props.wrong && difficulty !== "hard"
          ? m.map_that_is({ name: props.nameOf(props.wrong) })
          : null,
    )
    const timer = setTimeout(() => setFlash(null), 900)
    return () => clearTimeout(timer)
    // Only a new pick replays it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.pickId])

  // The element asked now can come again in learn sessions: its last result would give it away.
  const resultOf = (key: string): number | undefined => (key === props.target && !props.last ? undefined : props.results[key])
  const stateOf = (key: string): CellState => {
    if (props.revealed === key) return "revealed"
    if (flash === key) return "wrong"
    const attempt = resultOf(key)
    if (attempt === undefined || (difficulty === "hard" && key !== props.last)) return "open"
    return attempt === 1 ? "found" : attempt === 0 ? "failed" : "late"
  }

  return (
    <div className="flex w-full flex-col gap-2.5">
      <div className="relative rounded-[20px] border bg-card p-3 shadow-card md:p-5">
        <PeriodicGrid label={m.table_label()}>
          {cells.map((cell) => {
            const inPack = pickable.has(cell.key)
            const state = inPack ? stateOf(cell.key) : "open"
            const done = resultOf(cell.key) !== undefined
            // Easy shows every symbol and takes found elements off the table; normal names found ones.
            const showSymbol = inPack && (difficulty === "easy" || (difficulty === "normal" && done && state !== "wrong"))
            const position = { gridRow: cell.row, gridColumn: cell.column }
            if (!inPack) return <span key={cell.key} aria-hidden="true" className="aspect-square rounded-[6px] bg-secondary/60" style={position} />
            return (
              <button
                key={cell.key}
                type="button"
                style={position}
                disabled={props.last ? true : props.revealed ? props.revealed !== cell.key : difficulty === "easy" && done}
                aria-label={cellLabel(cell)}
                onClick={() => props.onPick(cell.key)}
                data-key={cell.key}
                data-state={state}
                className={cn(
                  "flex aspect-square cursor-pointer flex-col items-center justify-center rounded-[6px] border text-[13px] leading-none font-semibold transition-colors disabled:cursor-default md:text-sm",
                  state === "open" && "border-border-strong bg-map-land hover:border-brand-line hover:bg-brand-soft",
                  state === "found" && "border-success-line bg-success-soft text-foreground",
                  state === "late" && "border-warning/50 bg-warning/20 text-foreground",
                  state === "failed" && "border-destructive-line bg-destructive-soft text-foreground",
                  state === "wrong" && "border-destructive-line bg-destructive/60 text-primary-foreground",
                  state === "revealed" && "animate-pulse border-destructive bg-destructive text-primary-foreground",
                )}
              >
                {showSymbol && (
                  <>
                    <span className="hidden font-mono text-[8px] font-normal opacity-70 md:block">{cell.number}</span>
                    <span>{cell.symbol}</span>
                  </>
                )}
              </button>
            )
          })}
        </PeriodicGrid>
        {hint && (
          <p key={props.pickId} role="status" className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-[10px] border bg-card/95 px-3 py-1.5 text-[13px] text-muted-foreground shadow-card" data-testid="map-hint">
            {hint}
          </p>
        )}
      </div>
    </div>
  )
}
