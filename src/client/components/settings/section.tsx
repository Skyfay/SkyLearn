import type { ReactNode } from "react"
import { encode } from "uqr"
import { cn } from "@/lib/utils"

/** A settings card: heading, short explanation, optional status on the right, then the content. */
export function Section({
  title,
  lead,
  status,
  children,
  className,
}: {
  title: string
  lead?: string
  status?: ReactNode
  children?: ReactNode
  className?: string
}) {
  return (
    <section className={cn("flex flex-col gap-4 rounded-2xl border bg-card p-5 shadow-card md:p-6", className)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold tracking-tight">{title}</h2>
          {lead && <p className="mt-1 text-[13px] text-muted-foreground">{lead}</p>}
        </div>
        {status}
      </div>
      {children}
    </section>
  )
}

/** Small status pill: green when active. */
export function StatusPill({ active, children }: { active: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[11px]",
        active ? "border-success/30 text-success" : "text-muted-foreground",
      )}
    >
      <span className={cn("size-1.5 rounded-full", active ? "bg-success" : "bg-muted-foreground")} aria-hidden="true" />
      {children}
    </span>
  )
}

/** QR code drawn as SVG rectangles from the text, on a white tile so scanners read it in dark mode. */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { data, size } = encode(text, { border: 2 })
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      className="size-44 rounded-lg bg-white p-1 text-black"
      shapeRendering="crispEdges"
    >
      {data.flatMap((row, y) =>
        row.map((dark, x) => (dark ? <rect key={`${x}-${y}`} x={x} y={y} width={1} height={1} fill="currentColor" /> : null)),
      )}
    </svg>
  )
}
