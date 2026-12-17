import { useEffect } from "react"
import { Link, useRouterState } from "@tanstack/react-router"
import { ArrowLeftIcon, ChevronRightIcon } from "lucide-react"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar"
import { ScrollArea } from "@/components/ui/scroll-area"
import { LogoMark } from "@/components/layout/logo"
import { AccountMenu } from "@/components/layout/account-menu"
import { mainNav, type NavItem } from "@/components/layout/nav"
import { adminNav, isActiveAdminItem, isAdminPath } from "@/components/admin/nav"
import { useQuery } from "@tanstack/react-query"
import { collectionTitle, kindIcon, packKind } from "@/components/learn/labels"
import { contentIndexQuery, localized } from "@/lib/content"
import { usePins } from "@/lib/learning/pins"
import { useLearnToday } from "@/lib/learning/selection"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { instance } from "@/lib/instance"

// Sidebar of the design canvas: 264 px open, a 68 px icon rail when collapsed (toggle in the top
// bar in front of the breadcrumb, or Ctrl/⌘+B). Settings live in the account menu at the bottom. On the rail every entry is a
// 40 px square centred on the same axis. Topics have their own page (/topics, as on phones); the
// sidebar lists only the pinned ones, so it stays short however many packs there are.
export function AppSidebar() {
  const { setOpenMobile } = useSidebar()
  const pathname = useRouterState({ select: (s) => s.location.pathname })

  // Close the phone sheet after navigating.
  useEffect(() => setOpenMobile(false), [pathname, setOpenMobile])

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-3 pt-3.5 group-data-[collapsible=icon]:px-0">
        <div className="flex h-8 items-center gap-2 px-1 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
          <Link to="/dashboard" className="inline-flex items-center gap-2.5 text-base font-semibold tracking-tight">
            <LogoMark />
            <span className="group-data-[collapsible=icon]:hidden">{instance.name}</span>
          </Link>
        </div>
      </SidebarHeader>

      {/* The ScrollArea scrolls; SidebarContent only lays the groups out. */}
      <ScrollArea className="flex-1">
        <SidebarContent className="flex-none overflow-visible px-1 group-data-[collapsible=icon]:overflow-visible group-data-[collapsible=icon]:px-0">
          {isAdminPath(pathname) ? (
            <AdminNav />
          ) : (
            <>
              <SidebarGroup className={railGroup}>
                <SidebarMenu aria-label={m.nav_main()} className={railMenu}>
                  {mainNav.map((item) => (
                    <NavLink key={item.to} item={item} />
                  ))}
                </SidebarMenu>
              </SidebarGroup>

              <PinnedNav />
            </>
          )}
        </SidebarContent>
      </ScrollArea>

      <SidebarFooter className="px-3 pb-3.5 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-0">
        <AccountMenu />
      </SidebarFooter>
    </Sidebar>
  )
}

/** On the rail: groups and menus centre their entries. */
const railGroup = "group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-0"
const railMenu = "group-data-[collapsible=icon]:items-center"

/**
 * The packs pinned on the topics page, or while nothing is pinned the three learned last; "All
 * topics" under them opens the topics page. The list stays short however many packs an instance
 * ships. It reads only the content index, the pins and the sessions per pack, not the progress, so
 * it costs no extra requests on pages that do not show progress.
 */
function PinnedNav() {
  const { data: index } = useQuery(contentIndexQuery)
  const pins = usePins()
  const learnToday = useLearnToday()
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const packs = index?.packs ?? []
  const byId = new Map(packs.map((pack) => [pack.id, pack]))
  const pinned = pins.ids.flatMap((id) => byId.get(id) ?? [])
  const recent = pinned.length
    ? []
    : packs
        .filter((pack) => learnToday.lastLearned(pack.id) > 0)
        .sort((a, b) => learnToday.lastLearned(b.id) - learnToday.lastLearned(a.id))
        .slice(0, 3)
  const entries = pinned.length ? pinned : recent
  const label = pinned.length || !recent.length ? m.nav_pinned() : m.nav_recent()
  return (
    <SidebarGroup className={railGroup}>
      <SidebarGroupLabel className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground-2 uppercase">{label}</SidebarGroupLabel>
      {!!index && pins.ready && learnToday.ready && !entries.length && (
        <p className="px-2 py-1.5 text-[13px] leading-snug text-muted-foreground-2 group-data-[collapsible=icon]:hidden" data-testid="nav-pinned-empty">
          {m.nav_pinned_empty()}
        </p>
      )}
      <SidebarMenu aria-label={label} className={railMenu}>
        {entries.map((pack) => {
          const Icon = kindIcon(packKind(pack), pack.collection)
          const title = localized(pack.title)
          const active = pathname === `/topics/${pack.id}` || pathname === `/learn/${pack.id}`
          return (
            <SidebarMenuItem key={pack.id} className="group-data-[collapsible=icon]:w-auto">
              <SidebarMenuButton
                isActive={active}
                tooltip={title}
                render={<Link to="/topics/$packId" params={{ packId: pack.id }} />}
                className="h-11 gap-[11px] rounded-[9px] px-1.5 text-sm text-muted-foreground group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! data-active:text-foreground"
                data-testid={`nav-pin-${pack.id}`}
              >
                <span
                  className={cn(
                    "inline-flex size-7 flex-none items-center justify-center rounded-lg border [&_svg]:size-[15px]",
                    learnToday.started(pack.id) ? "border-brand-line bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground",
                  )}
                >
                  <Icon aria-hidden="true" />
                </span>
                <span className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
                  <span className={cn("truncate text-[13px] text-foreground", active && "font-semibold")}>{title}</span>
                  <span className="truncate text-[11px] text-muted-foreground">
                    {collectionTitle(pack.collection)} · {m.pack_items({ count: pack.itemCount })}
                  </span>
                </span>
              </SidebarMenuButton>
            </SidebarMenuItem>
          )
        })}
      </SidebarMenu>
      <Link
        to="/topics"
        className="mt-1 flex h-8 items-center gap-1.5 rounded-lg px-2 text-[13px] text-muted-foreground hover:text-foreground group-data-[collapsible=icon]:hidden"
        data-testid="nav-all-topics"
      >
        {m.topics_all()}
        <ChevronRightIcon aria-hidden="true" className="size-3.5" />
      </Link>
    </SidebarGroup>
  )
}

const navButton =
  "h-[38px] gap-[11px] rounded-[9px] px-2.5 text-sm text-muted-foreground group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! data-active:font-semibold data-active:text-foreground data-active:shadow-card [&_svg]:size-[18px] data-active:[&_svg]:text-brand-text"

/** In the admin area the sidebar holds the admin's own navigation and a way back into the app. */
function AdminNav() {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  return (
    <>
      <SidebarGroup className={railGroup}>
        <SidebarMenu className={railMenu}>
          <SidebarMenuItem className="group-data-[collapsible=icon]:w-auto">
            <SidebarMenuButton tooltip={m.admin_back_to_app()} render={<Link to="/dashboard" />} className={navButton}>
              <ArrowLeftIcon />
              <span className="group-data-[collapsible=icon]:hidden">{m.admin_back_to_app()}</span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
      <SidebarGroup className={railGroup}>
        <SidebarGroupLabel className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground-2 uppercase">{m.admin_nav()}</SidebarGroupLabel>
        <SidebarMenu aria-label={m.admin_nav()} className={railMenu}>
          {adminNav.map((item) => {
            const Icon = item.icon
            const label = item.label()
            return (
              <SidebarMenuItem key={item.to} className="group-data-[collapsible=icon]:w-auto">
                <SidebarMenuButton isActive={isActiveAdminItem(item, pathname)} tooltip={label} render={<Link to={item.to} />} className={navButton}>
                  <Icon />
                  <span className="group-data-[collapsible=icon]:hidden">{label}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            )
          })}
        </SidebarMenu>
      </SidebarGroup>
    </>
  )
}

function NavLink({ item }: { item: NavItem }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const active = [item.to, ...(item.also ?? [])].some((path) => pathname === path || pathname.startsWith(`${path}/`))
  const Icon = item.icon
  const label = item.label()

  return (
    <SidebarMenuItem className="group-data-[collapsible=icon]:w-auto">
      <SidebarMenuButton
        isActive={active}
        tooltip={label}
        render={<Link to={item.to} />}
        className={navButton}
      >
        <Icon />
        <span className="group-data-[collapsible=icon]:hidden">{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}
