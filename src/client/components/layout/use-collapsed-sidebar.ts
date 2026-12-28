import { useEffect, useRef } from "react"
import { useSidebar } from "@/components/ui/sidebar"

/** The session uses the sidebar's icon rail (design canvas); the sidebar opens again afterwards. */
export function useCollapsedSidebar() {
  const { open, setOpen } = useSidebar()
  const before = useRef(open)
  useEffect(() => {
    const restore = before.current
    setOpen(false)
    return () => setOpen(restore)
    // Only on entering and leaving the session.
  }, [])
}
