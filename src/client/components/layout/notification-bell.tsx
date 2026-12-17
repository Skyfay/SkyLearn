import { useNavigate } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { AwardIcon, BellIcon, FlameIcon, LayersIcon, SendIcon, XIcon } from "lucide-react"
import { Gem, gemName } from "@/components/awards/gem"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { apiFetch } from "@/lib/api"
import { contentIndexQuery, localized } from "@/lib/content"
import { inboxQuery, useInbox, type Inbox } from "@/lib/notifications"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import type { GemTier } from "@shared/awards"
import type { InboxItem } from "@shared/notifications"
import { brand } from "@/lib/instance"
import { ScrollArea } from "@/components/ui/scroll-area"

// The bell in the top bar: the in-app inbox of the notification service. Opening it marks every
// notice read; a notice goes with its × button (or Delete on the focused one), all of them with
// "Clear all".

export function NotificationBell({ signedIn }: { signedIn: boolean }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const inbox = useInbox(signedIn)
  if (!signedIn) return null
  const unread = inbox.data?.unread ?? 0

  const onOpenChange = (open: boolean) => {
    if (!open || !unread) return
    void apiFetch("/api/notifications/read", { body: {} }).then(() => {
      queryClient.setQueryData<Inbox>(inboxQuery.queryKey, (data) => data && { ...data, unread: 0, items: data.items.map((item) => ({ ...item, read: true })) })
    })
  }

  // Removes notices from the cached inbox right away; the server answer only refreshes it.
  const drop = (keep: (item: InboxItem) => boolean) =>
    queryClient.setQueryData<Inbox>(inboxQuery.queryKey, (data) => data && { ...data, items: data.items.filter(keep), unread: data.items.filter((item) => keep(item) && !item.read).length })
  const refresh = () => void queryClient.invalidateQueries({ queryKey: inboxQuery.queryKey })
  const remove = (id: string) => {
    drop((item) => item.id !== id)
    void apiFetch("/api/notifications/delete", { body: { id } }).then(refresh)
  }
  const clear = () => {
    drop(() => false)
    void apiFetch("/api/notifications/clear", { body: {} }).then(refresh)
  }
  const items = inbox.data?.items ?? []

  return (
    <DropdownMenu onOpenChange={onOpenChange}>
      <DropdownMenuTrigger
        render={
          <Button
            variant="outline"
            size="icon"
            className="relative size-9 rounded-[9px] bg-card"
            aria-label={unread ? `${m.notifications_open()} (${m.notifications_unread({ count: unread })})` : m.notifications_open()}
            data-testid="notification-bell"
          />
        }
      >
        <BellIcon />
        {unread > 0 && (
          <span
            className="absolute -top-1 -right-1 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-primary px-1 font-mono text-[10px] font-semibold text-primary-foreground"
            data-testid="notification-count"
          >
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(360px,calc(100vw-24px))] p-0" data-testid="notification-inbox">
        <div className="flex min-h-11 items-center justify-between gap-2 border-b py-1.5 pr-1.5 pl-3.5">
          <span className="text-sm font-semibold">{m.notifications_title()}</span>
          {items.length > 0 && (
            <Button variant="ghost" size="sm" className="h-8 text-xs text-muted-foreground hover:text-foreground" onClick={clear} data-testid="notifications-clear">
              {m.notifications_clear()}
            </Button>
          )}
        </div>
        {items.length ? (
          <ScrollArea viewportClassName="max-h-[min(420px,70vh)]">
            <div className="flex flex-col p-1">
              {items.map((item) => (
                <DropdownMenuItem
                  key={item.id}
                  className="group/notice items-start gap-3 rounded-md py-2.5 pr-1.5 pl-2.5"
                  onClick={() => item.url && void navigate({ href: item.url })}
                  onKeyDown={(event) => {
                    if (event.key !== "Delete" && event.key !== "Backspace") return
                    event.preventDefault()
                    remove(item.id)
                  }}
                  data-testid="notification-item"
                  data-type={item.type}
                >
                  <NoticeIcon item={item} />
                  <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <NoticeText item={item} />
                    <span className="font-mono text-[11px] text-muted-foreground">{relativeTime(item.createdAt)}</span>
                </div>
                {!item.read && <span className="mt-1.5 size-2 flex-none rounded-full bg-primary" aria-hidden="true" />}
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={m.notifications_delete()}
                  title={m.notifications_delete()}
                  className="-my-1 grid size-8 flex-none place-items-center rounded-md text-muted-foreground opacity-60 hover:bg-secondary hover:text-foreground hover:opacity-100 group-focus/notice:opacity-100"
                  onClick={(event) => {
                    // Delete only; the notice neither opens nor closes the menu.
                    event.stopPropagation()
                    event.preventDefault()
                    remove(item.id)
                  }}
                  data-testid="notification-delete"
                >
                  <XIcon aria-hidden="true" className="size-4" />
                </button>
              </DropdownMenuItem>
            ))}
            </div>
          </ScrollArea>
        ) : (
          <p className="px-3.5 py-6 text-center text-[13px] text-muted-foreground">{m.notifications_empty()}</p>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function NoticeIcon({ item }: { item: InboxItem }) {
  if (item.type === "award") return <Gem tier={Number(item.data.tier) as GemTier} size={28} decorative />
  const Icon = { review_due: LayersIcon, streak_risk: FlameIcon, test: SendIcon }[item.type] ?? AwardIcon
  return (
    <span className={cn("grid size-7 flex-none place-items-center rounded-lg bg-brand-soft text-brand-text", item.type === "streak_risk" && "text-warning")}>
      <Icon className="size-4" />
    </span>
  )
}

function NoticeText({ item }: { item: InboxItem }) {
  const index = useQuery({ ...contentIndexQuery, enabled: item.type === "award" })
  const count = Number(item.data.count ?? 0)
  let title: string
  let body: string
  switch (item.type) {
    case "review_due":
      title = m.notify_review_due_title()
      body = m.notify_review_due_body({ count })
      break
    case "streak_risk": {
      const due = Number(item.data.due ?? 0)
      title = m.notify_streak_risk_title({ count: Number(item.data.streak ?? 0) })
      body = due > 0 ? m.notify_streak_risk_body({ count: due }) : m.notify_streak_risk_body_none()
      break
    }
    case "award": {
      const pack = index.data?.packs.find((p) => p.id === item.data.pack)
      const gem = gemName(Number(item.data.tier) as GemTier)
      const percent = Number(item.data.percent ?? 0)
      title = m.notify_award_title()
      body = pack ? m.notify_award_body_pack({ gem, pack: localized(pack.title), percent }) : m.notify_award_body({ gem, percent })
      break
    }
    default:
      title = m.notify_test_title(brand)
      body = m.notify_test_body()
  }
  return (
    <>
      <span className="text-[13px] font-medium">{title}</span>
      <span className="text-[12.5px] leading-snug text-muted-foreground">{body}</span>
    </>
  )
}

function relativeTime(ms: number): string {
  const format = new Intl.RelativeTimeFormat(getLocale(), { numeric: "auto" })
  const minutes = Math.round((ms - Date.now()) / 60_000)
  if (Math.abs(minutes) < 60) return format.format(minutes, "minute")
  const hours = Math.round(minutes / 60)
  if (Math.abs(hours) < 24) return format.format(hours, "hour")
  return format.format(Math.round(hours / 24), "day")
}
