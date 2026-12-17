import { BarChart3Icon, HomeIcon, LayoutGridIcon, ZapIcon, type LucideIcon } from "lucide-react"
import { m } from "@/paraglide/messages.js"

export interface NavItem {
  to: "/dashboard" | "/learn" | "/topics" | "/stats"
  label: () => string
  icon: LucideIcon
  /** Other paths under which the entry counts as the current page. */
  also?: string[]
}

// Main entries of the sidebar (the mobile tab bar has its own, with the same order).
export const mainNav: NavItem[] = [
  { to: "/dashboard", label: m.nav_overview, icon: HomeIcon },
  { to: "/learn", label: m.nav_learn_today, icon: ZapIcon },
  { to: "/topics", label: m.nav_topics, icon: LayoutGridIcon, also: ["/collections"] },
  { to: "/stats", label: m.nav_statistics, icon: BarChart3Icon },
]
