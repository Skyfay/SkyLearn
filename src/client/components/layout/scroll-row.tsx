import { useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

/**
 * A horizontally scrolling row with arrow buttons on wide screens. The right arrow shows only
 * while more items follow, the left one only once the row has been scrolled; phones swipe.
 */
export function ScrollRow({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [edges, setEdges] = useState({ start: false, end: false })

  const update = useCallback(() => {
    const row = ref.current
    if (!row) return
    // Rounding: a zoomed page can leave the last pixel unreachable.
    const start = row.scrollLeft > 1
    const end = row.scrollLeft + row.clientWidth < row.scrollWidth - 1
    setEdges((old) => (old.start === start && old.end === end ? old : { start, end }))
  }, [])

  useEffect(() => {
    const row = ref.current
    if (!row) return
    update()
    const observer = new ResizeObserver(update)
    observer.observe(row)
    for (const child of row.children) observer.observe(child)
    row.addEventListener("scroll", update, { passive: true })
    return () => {
      observer.disconnect()
      row.removeEventListener("scroll", update)
    }
  }, [update, children])

  const scroll = (direction: 1 | -1) => {
    const row = ref.current
    if (!row) return
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    row.scrollBy({ left: direction * row.clientWidth * 0.8, behavior: reduce ? "auto" : "smooth" })
  }

  return (
    <div className="relative">
      <div ref={ref} className={cn("no-scrollbar overflow-x-auto", className)}>
        {children}
      </div>
      <ArrowButton side="start" visible={edges.start} onClick={() => scroll(-1)} />
      <ArrowButton side="end" visible={edges.end} onClick={() => scroll(1)} />
    </div>
  )
}

function ArrowButton({ side, visible, onClick }: { side: "start" | "end"; visible: boolean; onClick: () => void }) {
  const Icon = side === "start" ? ChevronLeftIcon : ChevronRightIcon
  return (
    <button
      type="button"
      onClick={onClick}
      tabIndex={visible ? 0 : -1}
      aria-hidden={!visible}
      aria-label={side === "start" ? m.common_scroll_back() : m.common_scroll_forward()}
      data-testid={`scroll-row-${side}`}
      className={cn(
        "absolute top-1/2 z-10 hidden size-9 -translate-y-1/2 items-center justify-center rounded-full border bg-card text-foreground shadow-card transition-[opacity,background-color] hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none md:flex",
        side === "start" ? "-left-4" : "-right-4",
        visible ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <Icon className="size-4" />
    </button>
  )
}
