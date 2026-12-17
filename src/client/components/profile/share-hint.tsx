import { useState } from "react"
import { Link, useNavigate } from "@tanstack/react-router"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { XIcon } from "lucide-react"
import { Gem } from "@/components/awards/gem"
import { Button } from "@/components/ui/button"
import { useIsMobile } from "@/hooks/use-mobile"
import { answerShareHint, ownProfileQuery, profileUrlPrefix } from "@/lib/profile"
import { m } from "@/paraglide/messages.js"
import { Panel } from "./panel"

// "Share your profile?" after the first diamond (design canvas "Hinweis beim ersten Mal"): a
// banner on the overview on wide screens, a sheet on phones. "Later" asks again with the next
// diamond, "Don't ask again" never; the server decides when to offer it (GET /api/profile).

export function ShareHint({ username }: { username: string | undefined }) {
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const mobile = useIsMobile()
  const { data } = useQuery({ ...ownProfileQuery, enabled: !!username })
  const [closed, setClosed] = useState(false)
  if (!username || !data?.shareHint || closed) return null

  const answer = async (action: "later" | "never") => {
    setClosed(true)
    await answerShareHint(action)
    queryClient.setQueryData(ownProfileQuery.queryKey, { ...data, shareHint: null })
  }
  const setUp = () => void navigate({ to: "/settings", search: { section: "profile" } })
  const text = m.profile_hint_text({ link: `${profileUrlPrefix()}${username}` })

  if (mobile) {
    return (
      <Panel open onOpenChange={(open) => !open && void answer("later")} title={m.profile_hint_title()} description={data.shareHint === "first" ? m.profile_hint_first() : m.profile_hint_next()} testId="share-hint">
        <div className="flex items-start gap-3">
          <Gem tier={5} size={40} decorative />
          <p className="text-[13px] leading-relaxed text-muted-foreground">{text}</p>
        </div>
        <Button onClick={setUp} className="h-11 rounded-[10px] font-semibold">
          {m.profile_hint_set_up()}
        </Button>
        <Button variant="outline" onClick={() => void answer("later")} className="h-11 rounded-[10px]">
          {m.profile_hint_later()}
        </Button>
        <Button variant="ghost" onClick={() => void answer("never")} className="h-11 rounded-[10px] text-muted-foreground">
          {m.profile_hint_never()}
        </Button>
      </Panel>
    )
  }
  return (
    <section className="flex items-center gap-4 rounded-2xl border border-brand-line bg-brand-soft px-5 py-3.5" aria-labelledby="share-hint-title" data-testid="share-hint">
      <Gem tier={5} size={34} decorative />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <strong id="share-hint-title" className="text-sm font-semibold">
          {data.shareHint === "first" ? m.profile_hint_banner() : m.profile_hint_banner_next()}
        </strong>
        <span className="text-[13px] text-muted-foreground">{m.profile_hint_banner_text()}</span>
      </div>
      <Button nativeButton={false} render={<Link to="/settings" search={{ section: "profile" }} />} className="h-9 rounded-[10px] px-3.5 font-semibold">
        {m.profile_hint_set_up_short()}
      </Button>
      <Button variant="outline" onClick={() => void answer("later")} className="h-9 rounded-[10px] px-3.5">
        {m.profile_hint_later()}
      </Button>
      <Button variant="ghost" size="icon" onClick={() => void answer("never")} aria-label={m.profile_hint_never()} title={m.profile_hint_never()} className="size-9">
        <XIcon aria-hidden="true" />
      </Button>
    </section>
  )
}
