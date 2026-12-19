import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { useNavigate } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { CornerDownLeftIcon, SearchIcon, SettingsIcon, type LucideIcon } from "lucide-react"
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar"
import { mainNav } from "@/components/layout/nav"
import { collectionIcon, collectionIds, collectionTitle, groupOrder, groupTitle, kindIcon, kindOrder, packKind } from "@/components/learn/labels"
import { contentIndexQuery, localized, type ContentPack } from "@/lib/content"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"

// The global search of the sidebar (design canvas, "Search ⌘K" under the logo): one field that
// finds topics, areas and the main pages, opened by the button or with ⌘K / Ctrl+K anywhere.

type Result =
  | { kind: "page"; id: string; title: string; detail?: string; icon: LucideIcon; to: string }
  | { kind: "area"; id: string; title: string; detail?: string; icon: LucideIcon; collection: string }
  | { kind: "pack"; id: string; title: string; detail?: string; icon: LucideIcon; pack: string }

/** Lower case without accents, so "lander" finds "Länder" and "eur" finds "Europe". */
function fold(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase()
}

/**
 * How well every word of the query matches: 3 when the title starts with the query, 2 when a word
 * of the title does, 1 when every word appears anywhere in the searchable text, 0 for no match.
 */
function score(query: string[], title: string, text: string): number {
  if (!query.every((word) => text.includes(word))) return 0
  const head = query.join(" ")
  if (title.startsWith(head)) return 3
  if (title.split(/[\s\-–·,]+/).some((word) => word.startsWith(query[0]))) return 2
  return 1
}

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

/** The shortcut as the keyboard shows it. */
export const searchShortcut = isMac ? "⌘K" : "Ctrl K"

// Whether the dialog is open, shared by the sidebar field, the phone header button and the shortcut.
let searchOpen = false
const listeners = new Set<() => void>()

function setSearchOpen(open: boolean) {
  if (open === searchOpen) return
  searchOpen = open
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** The dialog and its shortcut, mounted once in the app layout (the sidebar is not mounted on phones). */
export function GlobalSearch() {
  const open = useSyncExternalStore(subscribe, () => searchOpen, () => false)

  // ⌘K / Ctrl+K opens (and closes) the search from anywhere in the app.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "k" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
      event.preventDefault()
      setSearchOpen(!searchOpen)
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [])

  return <SearchDialog open={open} onOpenChange={setSearchOpen} />
}

/** The search field under the logo in the sidebar; an icon on the collapsed rail. */
export function SearchButton() {
  return (
    <SidebarMenu className="group-data-[collapsible=icon]:items-center">
      <SidebarMenuItem className="group-data-[collapsible=icon]:w-auto">
        <SidebarMenuButton
          tooltip={`${m.nav_search()} · ${searchShortcut}`}
          onClick={() => setSearchOpen(true)}
          aria-haspopup="dialog"
          aria-keyshortcuts={isMac ? "Meta+K" : "Control+K"}
          className="h-9 gap-2.5 rounded-[9px] border bg-card px-2.5 text-[13px] text-muted-foreground hover:text-foreground group-data-[collapsible=icon]:size-10! group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:border-transparent group-data-[collapsible=icon]:bg-transparent group-data-[collapsible=icon]:p-0! [&_svg]:size-4"
          data-testid="nav-search"
        >
          <SearchIcon aria-hidden="true" />
          <span className="flex-1 text-left group-data-[collapsible=icon]:hidden">{m.nav_search()}</span>
          <kbd aria-hidden="true" className="rounded-md border bg-secondary px-1.5 font-mono text-[10.5px] leading-[18px] text-muted-foreground group-data-[collapsible=icon]:hidden">
            {searchShortcut}
          </kbd>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  )
}

/** The magnifier in the phone header, where there is no sidebar. */
export function SearchIconButton({ className }: { className?: string }) {
  return (
    <Button
      variant="outline"
      size="icon"
      className={cn("size-9 rounded-[9px] bg-card", className)}
      onClick={() => setSearchOpen(true)}
      aria-haspopup="dialog"
      aria-label={m.search_open()}
      data-testid="header-search"
    >
      <SearchIcon />
    </Button>
  )
}

function SearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const { data: index } = useQuery(contentIndexQuery)
  const navigate = useNavigate()
  const [query, setQuery] = useState("")
  const [active, setActive] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const listId = useId()

  // A fresh search every time it opens.
  useEffect(() => {
    if (open) {
      setQuery("")
      setActive(0)
    }
  }, [open])

  const groups = useMemo(() => buildResults(index?.packs ?? [], query), [index, query])
  const flat = groups.flatMap((group) => group.results)
  const current = Math.min(active, Math.max(flat.length - 1, 0))

  // Keep the highlighted entry in view while moving with the arrow keys.
  useEffect(() => {
    list.current?.querySelector(`[data-index="${current}"]`)?.scrollIntoView({ block: "nearest" })
  }, [current])

  const go = (result: Result | undefined) => {
    if (!result) return
    onOpenChange(false)
    if (result.kind === "page") void navigate({ to: result.to })
    else if (result.kind === "area") void navigate({ to: "/collections/$collectionId", params: { collectionId: result.collection } })
    else void navigate({ to: "/topics/$packId", params: { packId: result.pack } })
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      if (!flat.length) return
      const step = event.key === "ArrowDown" ? 1 : -1
      setActive((current + step + flat.length) % flat.length)
    } else if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault()
      go(flat[current])
    }
  }

  let position = -1
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        initialFocus={input}
        className="top-[12vh] translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-[560px]"
        data-testid="search-dialog"
      >
        <DialogTitle className="sr-only">{m.nav_search()}</DialogTitle>
        <div className="flex h-[52px] items-center gap-2.5 border-b px-4">
          <SearchIcon aria-hidden="true" className="size-[18px] flex-none text-muted-foreground" />
          <input
            ref={input}
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={flat.length ? `${listId}-${current}` : undefined}
            aria-label={m.search_placeholder()}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value)
              setActive(0)
            }}
            onKeyDown={onKeyDown}
            placeholder={m.search_placeholder()}
            autoComplete="off"
            spellCheck={false}
            className="h-full min-w-0 flex-1 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground"
            data-testid="search-input"
          />
          <kbd aria-hidden="true" className="hidden rounded-md border px-1.5 font-mono text-[11px] text-muted-foreground sm:inline">
            Esc
          </kbd>
        </div>

        <div ref={list} id={listId} role="listbox" aria-label={m.nav_search()} className="max-h-[min(420px,60vh)] overflow-y-auto overscroll-contain p-2">
          {!flat.length && (
            <p className="px-3 py-8 text-center text-[13px] text-muted-foreground" data-testid="search-empty">
              {m.search_no_match()}
            </p>
          )}
          {groups.map((group) => (
            <div key={group.id} role="group" aria-labelledby={`${listId}-${group.id}`} className="pb-1">
              <div id={`${listId}-${group.id}`} className="px-2.5 pt-2 pb-1.5 font-mono text-[10.5px] tracking-[0.08em] text-muted-foreground-2 uppercase">
                {group.title}
              </div>
              {group.results.map((result) => {
                position += 1
                const index = position
                const selected = index === current
                const Icon = result.icon
                return (
                  <div
                    key={`${result.kind}-${result.id}`}
                    id={`${listId}-${index}`}
                    role="option"
                    aria-selected={selected}
                    data-index={index}
                    data-testid={`search-result-${result.kind}-${result.id}`}
                    onMouseMove={() => index !== current && setActive(index)}
                    onClick={() => go(result)}
                    className={cn("flex h-11 cursor-pointer items-center gap-3 rounded-[9px] px-2.5", selected ? "bg-secondary text-foreground" : "text-muted-foreground")}
                  >
                    <span
                      className={cn(
                        "inline-flex size-7 flex-none items-center justify-center rounded-lg border [&_svg]:size-[15px]",
                        selected ? "border-brand-line bg-brand-soft text-brand-text" : "bg-secondary text-muted-foreground",
                      )}
                    >
                      <Icon aria-hidden="true" />
                    </span>
                    <span className="flex min-w-0 flex-1 items-baseline gap-2">
                      <span className="truncate text-sm text-foreground">{result.title}</span>
                      {result.detail && <span className="truncate text-xs text-muted-foreground">{result.detail}</span>}
                    </span>
                    {selected && <CornerDownLeftIcon aria-hidden="true" className="size-3.5 flex-none text-muted-foreground" />}
                  </div>
                )
              })}
            </div>
          ))}
        </div>

        <div className="hidden h-10 items-center gap-4 border-t px-4 font-mono text-[11px] text-muted-foreground sm:flex">
          <span>
            <Key>↑</Key> <Key>↓</Key> {m.search_hint_move()}
          </span>
          <span>
            <Key>↵</Key> {m.search_hint_open()}
          </span>
          <span>
            <Key>Esc</Key> {m.search_hint_close()}
          </span>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function Key({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded border bg-secondary px-1 text-[10.5px]">{children}</kbd>
}

interface ResultGroup {
  id: string
  title: string
  results: Result[]
}

/** At most this many topics while nothing is typed and when the query matches many. */
const PACK_LIMIT = 30

/**
 * The results for a query: pages, areas (collections) and topics (packs) whose title, area, group or
 * description contain every word of it, best matches first. An empty query lists the areas and
 * pages, so the dialog also works as a quick jump.
 */
function buildResults(packs: readonly ContentPack[], query: string): ResultGroup[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  const collections = collectionIds(packs)

  const pages: Result[] = [
    ...mainNav.map((item): Result => ({ kind: "page", id: item.to.slice(1), title: item.label(), icon: item.icon, to: item.to })),
    { kind: "page", id: "settings", title: m.page_settings_title(), icon: SettingsIcon, to: "/settings" },
  ]

  const areas: Result[] = collections.map((id) => {
    const count = packs.filter((pack) => pack.collection === id).length
    return { kind: "area", id, title: collectionTitle(id), detail: m.collection_summary_packs({ packs: count }), icon: collectionIcon(id), collection: id }
  })

  const sorted = [...packs].sort(
    (a, b) =>
      collections.indexOf(a.collection) - collections.indexOf(b.collection) ||
      groupOrder(a.group) - groupOrder(b.group) ||
      kindOrder(packKind(a)) - kindOrder(packKind(b)),
  )
  const topics: Result[] = sorted.map((pack) => ({
    kind: "pack",
    id: pack.id,
    title: localized(pack.title),
    detail: `${collectionTitle(pack.collection)} · ${m.pack_items({ count: pack.itemCount })}`,
    icon: kindIcon(packKind(pack), pack.collection),
    pack: pack.id,
  }))

  if (!words.length) {
    return [
      { id: "areas", title: m.search_group_areas(), results: areas },
      { id: "pages", title: m.search_group_pages(), results: pages },
    ].filter((group) => group.results.length)
  }

  const rank = (results: Result[], text: (result: Result) => string) =>
    results
      .map((result, order) => ({ result, order, score: score(words, fold(result.title), fold(`${result.title} ${text(result)}`)) }))
      .filter((entry) => entry.score > 0)
      .sort((a, b) => b.score - a.score || a.order - b.order)
      .map((entry) => entry.result)

  const byId = new Map(packs.map((pack) => [pack.id, pack]))
  const packText = (result: Result) => {
    const pack = byId.get(result.id)
    if (!pack) return ""
    // Both the current language and the base one, so "flags" also finds "Flaggen".
    return [
      collectionTitle(pack.collection),
      groupTitle(pack.group),
      localized(pack.shortTitle),
      localized(pack.description),
      ...Object.values(pack.title),
      ...Object.values(pack.shortTitle ?? {}),
    ].join(" ")
  }

  return [
    { id: "topics", title: m.search_group_topics(), results: rank(topics, packText).slice(0, PACK_LIMIT) },
    { id: "areas", title: m.search_group_areas(), results: rank(areas, (result) => result.id) },
    { id: "pages", title: m.search_group_pages(), results: rank(pages, (result) => result.id) },
  ].filter((group) => group.results.length)
}
