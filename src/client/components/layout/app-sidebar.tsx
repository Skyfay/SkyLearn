import { useEffect, useState } from "react"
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
import { SearchButton } from "@/components/layout/search-dialog"
import { mainNav, type NavItem } from "@/components/layout/nav"
import { adminNav, isActiveAdminItem, isAdminPath } from "@/components/admin/nav"
import { useQuery } from "@tanstack/react-query"
import { collectionIcon, collectionIds, collectionTitle, kindIcon, kindOrder, packKind } from "@/components/learn/labels"
import { contentIndexQuery, localized } from "@/lib/content"
import { usePins } from "@/lib/learning/pins"
import { useLearnToday } from "@/lib/learning/selection"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { instance } from "@/lib/instance"

// Sidebar of the design canvas: 264 px open, a 68 px icon rail when collapsed (toggle in the top
// bar in front of the breadcrumb, or Ctrl/⌘+B). Under the logo the global search (⌘K / Ctrl+K).
// Settings live in the account menu at the bottom. On the rail every entry is a 40 px square centred
// on the same axis. Below the main menu come the pinned topics, then one entry per collection whose
// kinds of pack fold out (folded by default, so the list stays short).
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
        <div className="mt-2.5 group-data-[collapsible=icon]:mt-1">
          <SearchButton />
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

              <SidebarGroup className={railGroup}>
                <SidebarGroupLabel className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground-2 uppercase">{m.nav_topics()}</SidebarGroupLabel>
                <TopicsNav />
              </SidebarGroup>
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
 * The packs pinned on the topics page, or while nothing is pinned the three learned last. The list
 * stays short however many packs an instance ships. It reads only the content index, the pins and the sessions per pack, not the progress, so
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
    </SidebarGroup>
  )
}

/** Collections the learner folded out, kept on the device; all are folded until opened. */
const EXPANDED_KEY = "skylearn.sidebar.expanded"

function useExpanded(): [Set<string>, (collection: string) => void] {
  const [expanded, setExpanded] = useState<Set<string>>(() => {
    try {
      const value: unknown = JSON.parse(localStorage.getItem(EXPANDED_KEY) ?? "[]")
      return new Set(Array.isArray(value) ? value.filter((id): id is string => typeof id === "string") : [])
    } catch {
      return new Set()
    }
  })
  const toggle = (collection: string) =>
    setExpanded((current) => {
      const next = new Set(current)
      if (!next.delete(collection)) next.add(collection)
      try {
        localStorage.setItem(EXPANDED_KEY, JSON.stringify([...next]))
      } catch {
        // Storage full or blocked: the choice lasts until the page reloads.
      }
      return next
    })
  return [expanded, toggle]
}

/**
 * The topics from content/index.json: an entry per collection that opens its overview, and under it
 * (folded out on request) one entry per kind of pack (countries, flags, capitals), which opens the
 * overview of that kind with a card per region.
 */
function TopicsNav() {
  const { data: index } = useQuery(contentIndexQuery)
  const location = useRouterState({ select: (s) => s.location })
  const [expanded, toggleExpanded] = useExpanded()
  if (!index) return null
  if (!index.packs.length) {
    return <p className="px-2 py-1.5 text-[13px] text-muted-foreground-2 group-data-[collapsible=icon]:hidden">{m.nav_topics_empty()}</p>
  }
  const { pathname } = location
  const searchKind = (location.search as { kind?: unknown }).kind
  const openPack = index.packs.find((pack) => pathname === `/topics/${pack.id}` || pathname === `/learn/${pack.id}`)
  return (
    <SidebarMenu aria-label={m.nav_topics()} className={railMenu}>
      {collectionIds(index.packs).map((collection) => {
        const packs = index.packs.filter((pack) => pack.collection === collection)
        const kinds = [...new Map(packs.map((pack) => [packKind(pack), pack])).entries()].sort(([a], [b]) => kindOrder(a) - kindOrder(b) || a.localeCompare(b))
        const Icon = collectionIcon(collection)
        const title = collectionTitle(collection)
        const onOverview = pathname === `/collections/${collection}`
        const active = onOverview || openPack?.collection === collection
        const open = expanded.has(collection)
        const listId = `topics-${collection}`
        return (
          <SidebarMenuItem key={collection} className="group-data-[collapsible=icon]:w-auto">
            <div className="flex items-center gap-1">
              <SidebarMenuButton
                tooltip={title}
                render={<Link to="/collections/$collectionId" params={{ collectionId: collection }} />}
                className="h-10 min-w-0 flex-1 gap-[11px] rounded-[9px] px-1.5 text-sm text-muted-foreground group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:flex-none group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! data-active:text-foreground"
                isActive={onOverview && !searchKind}
                data-testid={`nav-collection-${collection}`}
              >
                <span
                  className={cn(
                    "inline-flex size-7 flex-none items-center justify-center rounded-lg border [&_svg]:size-[15px]",
                    active ? "border-brand-line bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground",
                  )}
                >
                  <Icon aria-hidden="true" />
                </span>
                <span className={cn("truncate group-data-[collapsible=icon]:hidden", active && "font-semibold text-foreground")}>{title}</span>
              </SidebarMenuButton>
              <button
                type="button"
                onClick={() => toggleExpanded(collection)}
                aria-expanded={open}
                aria-controls={open ? listId : undefined}
                aria-label={m.sidebar_fold({ topic: title })}
                className="inline-flex size-8 flex-none cursor-pointer items-center justify-center rounded-lg text-muted-foreground hover:bg-sidebar-accent hover:text-foreground group-data-[collapsible=icon]:hidden"
                data-testid={`nav-fold-${collection}`}
              >
                <ChevronRightIcon aria-hidden="true" className={cn("size-4 transition-transform", open && "rotate-90")} />
              </button>
            </div>
            {open && (
              <div id={listId} className="my-0.5 mb-1.5 ml-[23px] flex flex-col gap-px border-l pl-3 group-data-[collapsible=icon]:hidden">
                {kinds.map(([kind, pack]) => {
                  const current = openPack ? openPack.collection === collection && packKind(openPack) === kind : onOverview && searchKind === kind
                  return (
                    <Link
                      key={kind}
                      to="/collections/$collectionId"
                      params={{ collectionId: collection }}
                      search={{ kind }}
                      aria-current={current ? "page" : undefined}
                      data-testid={`nav-kind-${collection}-${kind}`}
                      className={cn(
                        "flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px]",
                        current ? "bg-secondary font-semibold text-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <span aria-hidden="true" className={cn("size-[5px] rounded-full", current ? "bg-primary" : "bg-border-strong")} />
                      {localized(pack.shortTitle ?? pack.title)}
                    </Link>
                  )
                })}
              </div>
            )}
          </SidebarMenuItem>
        )
      })}
    </SidebarMenu>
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
