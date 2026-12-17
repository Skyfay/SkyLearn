import { knownInMode, type ModeRow } from "@/lib/learning/collections"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// How much of a group or pack is known in a game mode (its first exercise there), as the group
// cards show it: "9 of 46 known" and a thin bar with the known share and after it the share that
// is due and not known yet.

/** Known items, items due, and the due items that are not known, of a row's first exercise. */
export function knownCounts(row: ModeRow) {
  const known = knownInMode(row) ?? new Set<string>()
  const dueKeys = row.pack.exercises.find((exercise) => exercise.id === row.exerciseIds[0])?.dueKeys ?? []
  return { known: known.size, due: dueKeys.length, dueOnly: dueKeys.filter((key) => !known.has(key)).length }
}

/** "9 of 46 known" with the number set apart. */
export function KnownOf({ known, count, className }: { known: number; count: number; className?: string }) {
  // The message with a marker in place of the number, so the number can be styled.
  const [before, after = ""] = m.collection_known_of({ known: "\u0001", count }).split("\u0001")
  return (
    <span className={className}>
      {before}
      <span className="font-medium text-foreground">{known}</span>
      {after}
    </span>
  )
}

export function KnownBar({ known, dueOnly, count, className }: { known: number; dueOnly: number; count: number; className?: string }) {
  const share = (n: number) => `${count ? (n / count) * 100 : 0}%`
  return (
    <div aria-hidden="true" className={cn("flex h-1 overflow-hidden rounded-full bg-border-strong", className)}>
      <span className="bg-primary" style={{ width: share(known) }} />
      <span className="bg-primary/50" style={{ width: share(dueOnly) }} />
    </div>
  )
}
