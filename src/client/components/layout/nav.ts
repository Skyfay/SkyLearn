import { BarChart3Icon, HomeIcon, SettingsIcon, ShieldIcon, ZapIcon, type LucideIcon } from "lucide-react"
import { m } from "@/paraglide/messages.js"

export interface NavItem {
  to: "/dashboard" | "/learn" | "/stats" | "/settings" | "/admin"
  label: () => string
  icon: LucideIcon
}

// Main entries of the sidebar and the mobile tab bar.
export const mainNav: NavItem[] = [
  { to: "/dashboard", label: m.nav_overview, icon: HomeIcon },
  { to: "/learn", label: m.nav_learn_today, icon: ZapIcon },
  { to: "/stats", label: m.nav_statistics, icon: BarChart3Icon },
]

export const settingsNav: NavItem = { to: "/settings", label: m.nav_settings, icon: SettingsIcon }
// Shown to instance admins only, once roles exist.
export const adminNav: NavItem = { to: "/admin", label: m.nav_admin, icon: ShieldIcon }
