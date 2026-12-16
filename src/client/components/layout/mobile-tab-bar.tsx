import { Link, useRouterState } from "@tanstack/react-router"
import { BarChart3Icon, HomeIcon, LayoutGridIcon, MoreHorizontalIcon, ZapIcon } from "lucide-react"
import { useSidebar } from "@/components/ui/sidebar"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

const tab = "flex flex-1 flex-col items-center gap-1 pt-2.5 text-[11px] text-muted-foreground [&_svg]:size-[22px]"
const activeTab = "font-semibold text-brand-text"

// Phone navigation from the design canvas: four tabs and the raised "learn" button in the middle.
// "Topics" opens the sidebar as a sheet.
export function MobileTabBar() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { setOpenMobile } = useSidebar()

  return (
    <nav
      aria-label={m.nav_main()}
      className="fixed inset-x-0 bottom-0 z-20 flex h-[84px] border-t bg-sidebar px-2 pb-[env(safe-area-inset-bottom)] md:hidden"
    >
      <Link to="/dashboard" className={cn(tab, pathname === "/dashboard" && activeTab)}>
        <HomeIcon aria-hidden="true" />
        {m.nav_overview()}
      </Link>
      <button type="button" className={tab} onClick={() => setOpenMobile(true)}>
        <LayoutGridIcon aria-hidden="true" />
        {m.nav_topics()}
      </button>
      <Link
        to="/learn"
        aria-label={m.start_session()}
        className="-mt-[18px] flex size-16 flex-none items-center justify-center rounded-[20px] bg-primary text-primary-foreground shadow-[0_10px_30px_-10px_var(--brand-line)] [&_svg]:size-[26px]"
      >
        <ZapIcon aria-hidden="true" />
      </Link>
      <Link to="/stats" className={cn(tab, pathname === "/stats" && activeTab)}>
        <BarChart3Icon aria-hidden="true" />
        {m.nav_statistics()}
      </Link>
      <Link to="/settings" className={cn(tab, pathname === "/settings" && activeTab)}>
        <MoreHorizontalIcon aria-hidden="true" />
        {m.nav_more()}
      </Link>
    </nav>
  )
}
