import { useState } from "react"
import { Link } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { SparklesIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { collectionIds, collectionTitle, kindIcon, packKind } from "@/components/learn/labels"
import { contentIndexQuery, localized, type ContentPack } from "@/lib/content"
import { brand } from "@/lib/instance"
import { isRestricted, sessionQuery } from "@/lib/session"
import { markPacksSeen, whatsNewQuery, type PackChange } from "@/lib/whats-new"
import { m } from "@/paraglide/messages.js"

/** Rows the notice lists; the rest are counted. */
const MAX_ROWS = 6

/**
 * After an update: the packs that came out or grew since the learner last closed this notice. It
 * shows once per change and account: closing it, or opening one of the packs, marks every listed
 * pack seen on the server, so other devices do not show it again. Not during a session (`paused`).
 */
export function WhatsNewDialog({ paused }: { paused: boolean }) {
  const queryClient = useQueryClient()
  const { data: session } = useQuery(sessionQuery)
  const userId = session && !isRestricted(session) ? session.user.id : undefined
  const { data: changes } = useQuery({ ...whatsNewQuery(userId ?? ""), enabled: !!userId })
  const { data: index } = useQuery(contentIndexQuery)
  const [closed, setClosed] = useState(false)

  if (!userId || !changes?.length || !index || closed || paused) return null

  // Only packs this page knows (a page from before the update does not, and leaves them unseen).
  const packs = new Map(index.packs.map((pack) => [pack.id, pack]))
  const rows = changes.flatMap((change) => {
    const pack = packs.get(change.pack)
    return pack ? [{ change, pack }] : []
  })
  if (!rows.length) return null
  const order = collectionIds(rows.map((row) => row.pack))
  rows.sort((a, b) => order.indexOf(a.pack.collection) - order.indexOf(b.pack.collection) || Number(b.change.isNew) - Number(a.change.isNew))
  const shown = rows.slice(0, MAX_ROWS)

  const close = () => {
    setClosed(true)
    const ids = rows.map((row) => row.pack.id)
    void markPacksSeen(ids).then(() => queryClient.setQueryData(whatsNewQuery(userId).queryKey, (old) => old?.filter((change) => !ids.includes(change.pack))))
  }

  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="gap-5 sm:max-w-md" data-testid="whats-new">
        <DialogHeader className="items-center text-center sm:items-start sm:text-left">
          <span className="mb-1 inline-flex size-11 items-center justify-center rounded-[12px] border border-brand-line bg-brand-soft text-brand-text">
            <SparklesIcon aria-hidden="true" className="size-5" />
          </span>
          <DialogTitle className="text-lg">{m.whats_new_title(brand)}</DialogTitle>
          <DialogDescription>{m.whats_new_text()}</DialogDescription>
        </DialogHeader>
        <div className="overflow-hidden rounded-[14px] border bg-card shadow-card">
          {shown.map(({ change, pack }) => (
            <ChangeRow key={pack.id} change={change} pack={pack} onOpen={close} />
          ))}
          {rows.length > shown.length && (
            <p className="px-3.5 py-2.5 text-xs text-muted-foreground" data-testid="whats-new-more">
              {m.whats_new_more({ count: rows.length - shown.length })}
            </p>
          )}
        </div>
        <DialogFooter>
          <Button onClick={close} className="w-full sm:w-auto">
            {m.whats_new_close()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function ChangeRow({ change, pack, onOpen }: { change: PackChange; pack: ContentPack; onOpen: () => void }) {
  const Icon = kindIcon(packKind(pack), pack.collection)
  return (
    <Link
      to="/topics/$packId"
      params={{ packId: pack.id }}
      onClick={onOpen}
      className="flex min-h-[56px] items-center gap-3 border-b px-3.5 py-2.5 last:border-b-0 hover:bg-secondary/60"
      data-testid={`whats-new-${pack.id}`}
    >
      <span className="inline-flex size-9 flex-none items-center justify-center rounded-[10px] border bg-secondary text-muted-foreground">
        <Icon aria-hidden="true" className="size-[17px]" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-medium">{localized(pack.title)}</span>
        <span className="truncate text-xs text-muted-foreground">
          {collectionTitle(pack.collection)} · {m.pack_items({ count: pack.itemCount })}
        </span>
      </span>
      {change.isNew ? (
        <span className="flex-none rounded-full border border-brand-line bg-brand-soft px-2 py-0.5 text-[11px] font-medium text-brand-text">{m.whats_new_badge_new()}</span>
      ) : (
        <span className="flex-none font-mono text-[11px] text-muted-foreground">{m.whats_new_added({ count: change.added })}</span>
      )}
    </Link>
  )
}
