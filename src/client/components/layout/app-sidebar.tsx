import { useEffect } from "react"
import { Link, useNavigate, useRouterState } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { GlobeIcon, LayersIcon, LogOutIcon, PanelLeftIcon, SettingsIcon, type LucideIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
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
import { LogoMark } from "@/components/layout/logo"
import { adminNav, mainNav, settingsNav, type NavItem } from "@/components/layout/nav"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { collectionTitle } from "@/components/learn/labels"
import { contentIndexQuery, localized } from "@/lib/content"
import { overviewQuery, sessionQuery, signOut } from "@/lib/session"
import { m } from "@/paraglide/messages.js"

// Sidebar of the design canvas: 264 px open, a 68 px icon rail when collapsed (toggle top left,
// or Ctrl/⌘+B). On phones it opens as a sheet from the tab bar.
export function AppSidebar() {
  const { toggleSidebar, state, setOpenMobile } = useSidebar()
  const collapsed = state === "collapsed"
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const { data: session } = useQuery(sessionQuery)
  const { data: overview } = useQuery({ ...overviewQuery, enabled: !!session })
  const isAdmin = !!session && !!overview?.isAdmin

  // Close the phone sheet after navigating.
  useEffect(() => setOpenMobile(false), [pathname, setOpenMobile])

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader className="px-3 pt-3.5">
        <div className="flex items-center justify-between gap-2 px-1 group-data-[collapsible=icon]:flex-col">
          <Link to="/dashboard" className="inline-flex items-center gap-2.5 text-base font-semibold tracking-tight">
            <LogoMark />
            <span className="group-data-[collapsible=icon]:hidden">{m.app_name()}</span>
          </Link>
          <Button
            variant="outline"
            size="icon"
            className="hidden size-8 rounded-lg bg-transparent text-muted-foreground md:inline-flex"
            onClick={toggleSidebar}
            aria-label={m.sidebar_toggle()}
            aria-expanded={!collapsed}
          >
            <PanelLeftIcon />
          </Button>
        </div>
      </SidebarHeader>

      <SidebarContent className="px-1 group-data-[collapsible=icon]:px-[7px]">
        <SidebarGroup>
          <SidebarMenu aria-label={m.nav_main()}>
            {mainNav.map((item) => (
              <NavLink key={item.to} item={item} />
            ))}
          </SidebarMenu>
        </SidebarGroup>

        <SidebarGroup>
          <SidebarGroupLabel className="text-[11px] font-semibold tracking-[0.08em] text-muted-foreground-2 uppercase">
            {m.nav_topics()}
          </SidebarGroupLabel>
          <TopicsNav />
        </SidebarGroup>
      </SidebarContent>

      <SidebarFooter className="gap-1.5 px-3 pb-3.5 group-data-[collapsible=icon]:px-[15px]">
        <SidebarMenu>
          {isAdmin && <NavLink item={adminNav} />}
          <NavLink item={settingsNav} />
        </SidebarMenu>
        <AccountCard />
      </SidebarFooter>
    </Sidebar>
  )
}

const cardClass =
  "flex w-full items-center gap-2.5 rounded-[10px] border bg-card p-2 text-left group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-1"

function AccountCard() {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { data: session } = useQuery(sessionQuery)

  if (!session) {
    return (
      <Link to="/login" className={cardClass}>
        <span className="inline-flex size-[30px] flex-none items-center justify-center rounded-full bg-secondary text-[13px] font-semibold">
          ?
        </span>
        <span className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
          <span className="text-[13px] font-medium">{m.guest()}</span>
          <span className="font-mono text-[11px] text-muted-foreground">{m.not_signed_in()}</span>
        </span>
      </Link>
    )
  }

  const username = session.user.username ?? session.user.email
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className={cardClass} aria-label={m.account_menu()}>
        <span className="inline-flex size-[30px] flex-none items-center justify-center rounded-full bg-brand-soft text-[13px] font-semibold text-brand-text uppercase">
          {username.slice(0, 1)}
        </span>
        <span className="flex min-w-0 flex-col group-data-[collapsible=icon]:hidden">
          <span className="truncate text-[13px] font-medium">{session.user.username ? `@${session.user.username}` : username}</span>
          <span className="truncate font-mono text-[11px] text-muted-foreground">{session.user.email}</span>
        </span>
      </DropdownMenuTrigger>
      <DropdownMenuContent side="top" align="start" className="w-56">
        <DropdownMenuLabel className="truncate">{session.user.email}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link to="/settings" />}>
          <SettingsIcon aria-hidden="true" />
          {m.nav_settings()}
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={async () => {
            await signOut(queryClient)
            await navigate({ to: "/login" })
          }}
        >
          <LogOutIcon aria-hidden="true" />
          {m.sign_out()}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

const collectionIcons: Record<string, LucideIcon> = { geography: GlobeIcon }

/** The topics from content/index.json, grouped by collection (design canvas: tile, then packs). */
function TopicsNav() {
  const { data: index } = useQuery(contentIndexQuery)
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  if (!index?.packs.length) {
    return <p className="px-2 py-1.5 text-[13px] text-muted-foreground-2 group-data-[collapsible=icon]:hidden">{m.nav_topics_empty()}</p>
  }
  const collections = [...new Set(index.packs.map((pack) => pack.collection))]
  return (
    <SidebarMenu aria-label={m.nav_topics()}>
      {collections.map((collection) => {
        const packs = index.packs.filter((pack) => pack.collection === collection)
        const Icon = collectionIcons[collection] ?? LayersIcon
        const active = packs.some((pack) => pathname === `/topics/${pack.id}` || pathname === `/learn/${pack.id}`)
        return (
          <SidebarMenuItem key={collection}>
            <SidebarMenuButton
              tooltip={collectionTitle(collection)}
              render={<Link to="/topics/$packId" params={{ packId: packs[0].id }} />}
              className="h-10 gap-[11px] rounded-[9px] px-1.5 text-sm text-muted-foreground group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:p-0! data-active:text-foreground"
              isActive={active}
            >
              <span
                className={
                  "inline-flex size-7 flex-none items-center justify-center rounded-lg border [&_svg]:size-[15px] " +
                  (active ? "border-brand-line bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground")
                }
              >
                <Icon aria-hidden="true" />
              </span>
              <span className={"group-data-[collapsible=icon]:hidden " + (active ? "font-semibold text-foreground" : "")}>{collectionTitle(collection)}</span>
              <span className="ml-auto font-mono text-xs text-muted-foreground-2 group-data-[collapsible=icon]:hidden">{packs.length}</span>
            </SidebarMenuButton>
            <div className="my-0.5 mb-1.5 ml-[23px] flex flex-col gap-px border-l pl-3 group-data-[collapsible=icon]:hidden">
              {packs.map((pack) => {
                const current = pathname === `/topics/${pack.id}` || pathname === `/learn/${pack.id}`
                return (
                  <Link
                    key={pack.id}
                    to="/topics/$packId"
                    params={{ packId: pack.id }}
                    aria-current={current ? "page" : undefined}
                    className={
                      "flex h-8 items-center gap-2 rounded-lg px-2.5 text-[13px] " +
                      (current ? "bg-secondary font-semibold text-foreground" : "text-muted-foreground hover:text-foreground")
                    }
                  >
                    <span aria-hidden="true" className={"size-[5px] rounded-full " + (current ? "bg-primary" : "bg-border-strong")} />
                    {localized(pack.title)}
                  </Link>
                )
              })}
            </div>
          </SidebarMenuItem>
        )
      })}
    </SidebarMenu>
  )
}

function NavLink({ item }: { item: NavItem }) {
  const pathname = useRouterState({ select: (s) => s.location.pathname })
  const active = pathname === item.to || pathname.startsWith(`${item.to}/`)
  const Icon = item.icon
  const label = item.label()

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={active}
        tooltip={label}
        render={<Link to={item.to} />}
        className="h-[38px] gap-[11px] rounded-[9px] px-2.5 text-sm text-muted-foreground group-data-[collapsible=icon]:size-[38px]! group-data-[collapsible=icon]:justify-center data-active:font-semibold data-active:text-foreground data-active:shadow-card [&_svg]:size-[18px] data-active:[&_svg]:text-brand-text"
      >
        <Icon />
        <span>{label}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  )
}
