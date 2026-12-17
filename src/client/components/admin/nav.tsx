import { Link, useRouterState } from "@tanstack/react-router"
import { FileTextIcon, HistoryIcon, LayoutDashboardIcon, SlidersHorizontalIcon, UsersIcon, type LucideIcon } from "lucide-react"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

export interface AdminNavItem {
  to: "/admin" | "/admin/users" | "/admin/log" | "/admin/instance" | "/admin/legal"
  label: () => string
  icon: LucideIcon
}

// The admin area's own navigation: in the sidebar (instead of the app's entries) on wider screens,
// as a row of pills on top of each admin page on phones.
export const adminNav: AdminNavItem[] = [
  { to: "/admin", label: m.admin_nav_overview, icon: LayoutDashboardIcon },
  { to: "/admin/users", label: m.admin_nav_users, icon: UsersIcon },
  { to: "/admin/log", label: m.admin_nav_log, icon: HistoryIcon },
  { to: "/admin/instance", label: m.admin_nav_instance, icon: SlidersHorizontalIcon },
  { to: "/admin/legal", label: m.admin_nav_legal, icon: FileTextIcon },
]

export function isAdminPath(pathname: string): boolean {
  return pathname === "/admin" || pathname.startsWith("/admin/")
}

export function isActiveAdminItem(item: AdminNavItem, pathname: string): boolean {
  return item.to === "/admin" ? pathname === "/admin" || pathname === "/admin/" : pathname === item.to || pathname.startsWith(`${item.to}/`)
}

/** The pill row of phones (and small tablets, where the sidebar is a sheet). */
export function AdminPills({ className }: { className?: string }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  return (
    <nav aria-label={m.admin_nav()} className={cn("-mx-[18px] flex gap-1.5 overflow-x-auto px-[18px] pb-1", className)}>
      {adminNav.map((item) => {
        const active = isActiveAdminItem(item, pathname)
        return (
          <Link
            key={item.to}
            to={item.to}
            aria-current={active ? "page" : undefined}
            className={cn(
              "inline-flex h-10 flex-none items-center rounded-full border px-4 text-sm font-medium",
              active ? "border-brand-line bg-brand-soft text-brand-text" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {item.label()}
          </Link>
        )
      })}
    </nav>
  )
}
