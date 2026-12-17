import { useState } from "react"
import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { CopyIcon, GlobeIcon } from "lucide-react"
import { PROFILE_SECTIONS, type ProfileSettings, type PublicProfile } from "@shared/profile"
import { Button } from "@/components/ui/button"
import { contentIndexQuery, localized } from "@/lib/content"
import { instance } from "@/lib/instance"
import { copyText, profileUrl, publicProfileQuery, visibleSections } from "@/lib/profile"
import { m } from "@/paraglide/messages.js"
import { Panel } from "./panel"

// "Share profile" (design canvas "Teilen-Dialog, Vorschaubild"): how the link preview looks in
// chats (the same numbers as the 1200 × 630 image the Worker draws), the link to copy and how many
// sections are visible.

export function ShareDialog({ open, onOpenChange, username, settings }: { open: boolean; onOpenChange: (open: boolean) => void; username: string; settings: ProfileSettings }) {
  const { data: profile } = useQuery({ ...publicProfileQuery(username), enabled: open && settings.enabled })
  const [copied, setCopied] = useState(false)
  const url = profileUrl(username)
  const copy = async () => {
    if (await copyText(url)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }
  return (
    <Panel open={open} onOpenChange={onOpenChange} title={m.profile_share_title()} testId="share-dialog">
      <PreviewCard username={username} profile={profile ?? null} />
      <p className="text-xs text-muted-foreground">{m.profile_share_preview_note()}</p>
      <div className="flex gap-2">
        <input readOnly value={url} aria-label={m.profile_link()} onFocus={(event) => event.currentTarget.select()} className="h-11 min-w-0 flex-1 rounded-[10px] border bg-background px-3.5 text-sm" data-testid="share-url" />
        <Button onClick={copy} className="h-11 rounded-[10px] px-4 font-semibold">
          <CopyIcon aria-hidden="true" />
          <span aria-live="polite">{copied ? m.profile_copied() : m.common_copy()}</span>
        </Button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3 text-[13px]">
        <span className="inline-flex items-center gap-1.5 text-muted-foreground">
          <GlobeIcon aria-hidden="true" className="size-3.5 text-success" />
          {m.profile_share_visible({ count: visibleSections(settings), total: PROFILE_SECTIONS.length })}
        </span>
        <Link to="/settings" search={{ section: "profile" }} onClick={() => onOpenChange(false)} className="font-medium text-brand-text underline-offset-4 hover:underline">
          {m.profile_share_choose()}
        </Link>
      </div>
    </Panel>
  )
}

/** The link preview as chats show it: initial, name, up to three numbers and the address. */
function PreviewCard({ username, profile }: { username: string; profile: PublicProfile | null }) {
  const { data: index } = useQuery(contentIndexQuery)
  const best = profile?.topics?.length ? [...profile.topics].sort((a, b) => b.known - a.known)[0] : null
  const bestPack = best && best.known > 0 ? index?.packs.find((pack) => pack.id === best.packId) : undefined
  const gems = profile?.gems ? Object.values(profile.gems.tiers).reduce((sum, n) => sum + n, 0) : null
  const stats = [
    profile?.streak ? { value: String(profile.streak.current), label: m.profile_og_streak({ count: profile.streak.current }) } : null,
    best && bestPack ? { value: `${best.known}/${best.count}`, label: localized(bestPack.title) } : null,
    gems !== null ? { value: String(gems), label: m.profile_og_gems({ count: gems }) } : null,
  ].filter((stat) => stat !== null)
  return (
    <div className="dark flex aspect-[1200/630] flex-col justify-between rounded-xl border bg-card p-[5%] text-foreground" data-testid="share-preview">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="flex size-11 items-center justify-center rounded-full border border-brand-line bg-brand-soft text-lg font-semibold text-brand-text">
          {[...username][0]?.toUpperCase()}
        </span>
        <div className="flex min-w-0 flex-col">
          <strong className="truncate text-xl leading-tight font-semibold">{username}</strong>
          <span className="truncate text-xs text-muted-foreground">{m.profile_og_tagline({ app: instance.name })}</span>
        </div>
      </div>
      <dl className="flex gap-5">
        {stats.map((stat) => (
          <div key={stat.label} className="flex min-w-0 flex-col">
            <dd className="text-xl leading-tight font-semibold">{stat.value}</dd>
            <dt className="truncate text-[11px] text-muted-foreground">{stat.label}</dt>
          </div>
        ))}
      </dl>
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
        <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
        {location.host}
      </span>
    </div>
  )
}
