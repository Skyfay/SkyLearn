import { useMemo, useState, type ReactNode } from "react"
import { Link } from "@tanstack/react-router"
import { useQuery } from "@tanstack/react-query"
import { CalendarDaysIcon, CircleCheckIcon, FlameIcon, GlobeIcon, LinkIcon, PencilIcon, Share2Icon } from "lucide-react"
import { daysBefore } from "@shared/learning/streak"
import { CALENDAR_WEEKS, type DayShade, type PublicProfile, type PublicTopic } from "@shared/profile"
import type { GemTier } from "@shared/awards"
import { Gem, gemName } from "@/components/awards/gem"
import { collectionTitle } from "@/components/learn/labels"
import { ProgressRing } from "@/components/learn/progress-ring"
import { InstanceLinks } from "@/components/layout/instance-links"
import { LanguageSwitch } from "@/components/layout/language-switch"
import { LogoMark } from "@/components/layout/logo"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { contentIndexQuery, localized, type ContentPack } from "@/lib/content"
import { brand, instance } from "@/lib/instance"
import { copyText, profileUrl } from "@/lib/profile"
import { sessionQuery } from "@/lib/session"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { getLocale } from "@/paraglide/runtime.js"
import { ProfileMapPanel } from "./profile-map"

// The public profile (design canvas "Profil · A mit Lerntagen und Karte"): a business card with
// the initial, name and "learning since", the four numbers, the learning days of the last 30
// weeks (15 on phones), the gems, the topics with their known share (map topics open their map)
// and, for visitors without an account, an invitation to try the app.

const SHADE: Record<DayShade, string> = { 0: "bg-secondary", 1: "bg-primary/35", 2: "bg-primary/55", 3: "bg-primary/80", 4: "bg-primary" }
const TIERS = [5, 4, 3, 2, 1] as const

export function ProfilePage({ username, profile, loading }: { username: string; profile: PublicProfile | null; loading: boolean }) {
  const { data: session } = useQuery(sessionQuery)
  const own = !!profile && session?.user.username === profile.username
  return (
    <div className="flex min-h-svh flex-col">
      <header className="flex h-[60px] items-center justify-between gap-3 border-b px-4 md:px-8">
        <Link to="/" className="inline-flex min-w-0 items-center gap-2.5 font-semibold tracking-tight">
          <LogoMark />
          <span className="truncate">{instance.name}</span>
        </Link>
        <div className="flex items-center gap-1.5 md:gap-2">
          <span className="max-md:hidden">
            <LanguageSwitch />
          </span>
          <ThemeToggle />
          {session ? (
            <Button nativeButton={false} render={<Link to="/dashboard" />} className="h-9 rounded-[10px] px-3.5 font-semibold">
              {m.profile_to_app()}
            </Button>
          ) : (
            <>
              <Link to="/login" className="px-2 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline max-md:hidden">
                {m.sign_in()}
              </Link>
              <Button nativeButton={false} render={<Link to="/" />} className="h-9 rounded-[10px] px-3.5 font-semibold">
                <span className="md:hidden">{m.profile_start()}</span>
                <span className="max-md:hidden">{m.profile_learn_free()}</span>
              </Button>
            </>
          )}
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-[712px] flex-1 flex-col gap-5 px-4 pt-8 pb-16 md:gap-6 md:pt-11">
        {loading ? (
          <div className="flex flex-col items-center gap-3" role="status">
            <Skeleton className="size-24 rounded-full" />
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-4 w-56" />
            <span className="sr-only">{m.session_loading()}</span>
          </div>
        ) : profile ? (
          <ProfileContent profile={profile} own={own} signedIn={!!session} />
        ) : (
          <div className="flex flex-col items-center gap-4 py-16 text-center" data-testid="profile-missing">
            <h1 className="text-2xl font-semibold tracking-tight">{m.profile_missing_title()}</h1>
            <p className="max-w-[420px] text-sm text-muted-foreground">{m.profile_missing_text({ name: username })}</p>
            <Button nativeButton={false} render={<Link to="/" />} variant="secondary" className="h-10 rounded-[10px] px-4">
              {m.profile_missing_home(brand)}
            </Button>
          </div>
        )}
      </main>
      <InstanceLinks className="justify-center px-5 pb-6" />
    </div>
  )
}

function ProfileContent({ profile, own, signedIn }: { profile: PublicProfile; own: boolean; signedIn: boolean }) {
  const index = useQuery(contentIndexQuery)
  const packs = useMemo(() => new Map((index.data?.packs ?? []).map((pack) => [pack.id, pack])), [index.data])
  const [mapOpen, setMapOpen] = useState<string | null>(null)
  const topics = (profile.topics ?? []).filter((topic) => packs.size === 0 || packs.has(topic.packId))
  const mapTopics = topics.filter((topic) => topic.map)
  const locale = getLocale()
  const since = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(new Date(`${profile.since}-15T12:00:00Z`))
  const gemTotal = profile.gems ? Object.values(profile.gems.tiers).reduce((sum, n) => sum + n, 0) : 0

  return (
    <>
      {own && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-brand-line bg-brand-soft px-4 py-2.5 text-[13px]" data-testid="profile-own-note">
          <span>{m.profile_own_note()}</span>
          <Link to="/settings" search={{ section: "profile" }} className="inline-flex items-center gap-1.5 font-medium text-brand-text hover:underline">
            <PencilIcon aria-hidden="true" className="size-3.5" />
            {m.profile_own_edit()}
          </Link>
        </div>
      )}
      <section className="flex flex-col items-center gap-3 text-center" data-testid="profile-card">
        <span aria-hidden="true" className="flex size-20 items-center justify-center rounded-full border-2 border-brand-line bg-brand-soft text-[34px] font-semibold text-brand-text md:size-24 md:text-[40px]">
          {[...profile.username][0]?.toUpperCase()}
        </span>
        <div className="flex flex-col gap-1">
          <h1 className="text-[28px] font-semibold tracking-[-0.03em] md:text-[32px]" data-testid="profile-name">
            {profile.username}
          </h1>
          <p className="text-sm text-muted-foreground">{m.profile_since({ date: since })}</p>
        </div>
        <ShareButtons username={profile.username} />
      </section>

      {(profile.streak || profile.known !== undefined || profile.gems) && (
        <dl className="grid grid-cols-2 gap-2.5 md:grid-cols-4 md:gap-3" data-testid="profile-numbers">
          {profile.streak && (
            <>
              <NumberCard icon={<FlameIcon className="size-3.5" />} label={m.profile_streak()} value={m.dashboard_days({ count: profile.streak.current })} note={m.profile_streak_record({ count: profile.streak.record })} id="streak" />
              <NumberCard
                icon={<CalendarDaysIcon className="size-3.5" />}
                label={m.stats_days()}
                value={new Intl.NumberFormat(locale).format(profile.streak.days)}
                note={profile.streak.firstDay ? m.profile_days_since({ date: shortDate(profile.streak.firstDay) }) : m.profile_days_none()}
                id="days"
              />
            </>
          )}
          {profile.known !== undefined && (
            <NumberCard
              icon={<CircleCheckIcon className="size-3.5" />}
              label={m.profile_stat_known()}
              value={new Intl.NumberFormat(locale).format(profile.known)}
              note={m.profile_known_topics({ count: topics.length })}
              id="known"
            />
          )}
          {profile.gems && (
            <NumberCard
              icon={<Gem tier={5} size={14} decorative />}
              label={m.profile_gems()}
              value={String(gemTotal)}
              note={m.profile_gems_diamonds({ count: profile.gems.tiers["5"] })}
              id="gems"
            />
          )}
        </dl>
      )}

      {profile.calendar && <Calendar today={profile.calendar.today} days={profile.calendar.days} />}

      {profile.gems && (
        <Card title={m.profile_gems()} note={m.profile_gems_note()} testId="profile-gems">
          {gemTotal === 0 ? (
            <p className="text-[13px] text-muted-foreground">{m.profile_gems_empty()}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {TIERS.filter((tier) => profile.gems!.tiers[String(tier) as "1"] > 0).map((tier) => (
                <li key={tier} className="flex items-center gap-2.5 rounded-xl border bg-background px-3 py-2" data-testid={`profile-gem-${tier}`}>
                  <Gem tier={tier as GemTier} size={26} decorative />
                  <span className="flex flex-col leading-tight">
                    <span className="font-mono text-sm font-semibold">{profile.gems!.tiers[String(tier) as "1"]}×</span>
                    <span className="text-[11px] text-muted-foreground">{gemName(tier as GemTier)}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {profile.topics && (
        <Card title={m.profile_topics()} note={m.profile_topics_count({ count: topics.length })} testId="profile-topics">
          {topics.length === 0 ? (
            <p className="text-[13px] text-muted-foreground">{m.profile_topics_empty()}</p>
          ) : (
            <ul className="flex flex-col gap-2">
              {topics.map((topic) => (
                <TopicRow key={topic.packId} topic={topic} pack={packs.get(topic.packId)} onMap={() => setMapOpen(topic.packId)} />
              ))}
            </ul>
          )}
        </Card>
      )}

      {!signedIn && (
        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-dashed px-5 py-4" data-testid="profile-invite">
          <div className="flex flex-col gap-0.5">
            <strong className="text-sm font-semibold">{m.profile_invite_title()}</strong>
            <span className="text-[13px] text-muted-foreground">{m.profile_invite_text()}</span>
          </div>
          <Button nativeButton={false} render={<Link to="/" />} className="h-10 rounded-[10px] px-4 font-semibold">
            {m.profile_invite_button(brand)}
          </Button>
        </section>
      )}

      {mapTopics.length > 0 && <ProfileMapPanel topics={mapTopics} packs={packs} open={mapOpen} onOpenChange={setMapOpen} />}
    </>
  )
}

function shortDate(date: string): string {
  return new Intl.DateTimeFormat(getLocale(), { day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00Z`))
}

/** Share through the device (phones) or copy; "Copy link" always copies. */
function ShareButtons({ username }: { username: string }) {
  const [copied, setCopied] = useState(false)
  const url = profileUrl(username)
  const copy = async () => {
    if (await copyText(url)) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }
  const share = async () => {
    if (typeof navigator.share === "function") {
      await navigator.share({ title: `${username} · ${instance.name}`, url }).catch(() => undefined)
      return
    }
    await copy()
  }
  return (
    <div className="flex gap-2 max-md:w-full">
      <Button variant="outline" onClick={share} className="h-10 rounded-[10px] px-3.5 max-md:flex-1">
        <Share2Icon aria-hidden="true" />
        {m.profile_share()}
      </Button>
      <Button variant="outline" onClick={copy} className="h-10 rounded-[10px] px-3.5 max-md:flex-1" data-testid="profile-copy">
        <LinkIcon aria-hidden="true" />
        <span aria-live="polite">{copied ? m.profile_copied() : m.profile_copy_link()}</span>
      </Button>
    </div>
  )
}

function NumberCard({ icon, label, value, note, id }: { icon: ReactNode; label: string; value: string; note: string; id: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-2xl border bg-card px-4 py-3.5 shadow-card" data-testid={`profile-number-${id}`}>
      <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <span aria-hidden="true" className="text-brand-text">
          {icon}
        </span>
        {label}
      </dt>
      <dd className="text-2xl font-semibold tracking-[-0.03em]" data-testid={`profile-value-${id}`}>
        {value}
      </dd>
      <dd className="text-xs text-muted-foreground">{note}</dd>
    </div>
  )
}

function Card({ title, note, children, testId }: { title: string; note?: string; children: ReactNode; testId: string }) {
  return (
    <section className="flex flex-col gap-3.5 rounded-2xl border bg-card px-4 py-[18px] shadow-card md:px-5" data-testid={testId}>
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-semibold">{title}</h2>
        {note && <span className="text-xs text-muted-foreground">{note}</span>}
      </div>
      {children}
    </section>
  )
}

/** Learning days as shades, Monday on top; phones show the last 15 weeks. */
function Calendar({ today, days }: { today: string; days: Record<string, DayShade> }) {
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7
  const first = daysBefore(today, weekday + 7 * (CALENDAR_WEEKS - 1))
  const cells = Array.from({ length: CALENDAR_WEEKS * 7 }, (_, i) => {
    const date = daysBefore(first, -i)
    return { date, week: Math.floor(i / 7), shade: days[date] ?? 0, future: date > today }
  })
  const weekdayName = (i: number) => new Intl.DateTimeFormat(getLocale(), { weekday: "short" }).format(new Date(Date.UTC(2024, 0, 1 + i, 12)))
  const dayFormat = new Intl.DateTimeFormat(getLocale(), { weekday: "short", day: "numeric", month: "short" })
  return (
    <Card title={m.stats_days()} testId="profile-calendar">
      <span className="-mt-2 text-xs text-muted-foreground">
        <span className="max-md:hidden">{m.profile_weeks({ count: CALENDAR_WEEKS })}</span>
        <span className="md:hidden">{m.profile_weeks({ count: CALENDAR_WEEKS / 2 })}</span>
      </span>
      <div className="flex gap-2 overflow-hidden">
        <div aria-hidden="true" className="grid grid-rows-[repeat(7,minmax(0,1fr))] gap-[3px] font-mono text-[10px] leading-none text-muted-foreground-2 max-md:hidden">
          {Array.from({ length: 7 }, (_, i) => (
            <span key={i} className="flex items-center">
              {i % 2 === 0 ? weekdayName(i) : ""}
            </span>
          ))}
        </div>
        <div
          role="img"
          aria-label={m.profile_days_label({ count: CALENDAR_WEEKS })}
          className="grid flex-1 grid-flow-col grid-rows-[repeat(7,auto)] gap-[3px] max-md:auto-cols-fr md:auto-cols-fr"
          data-testid="profile-activity"
        >
          {cells.map((cell) => (
            <span
              key={cell.date}
              title={cell.future ? undefined : dayFormat.format(new Date(`${cell.date}T12:00:00Z`))}
              data-date={cell.date}
              data-shade={cell.shade}
              className={cn(
                "aspect-square rounded-[3px]",
                cell.week < CALENDAR_WEEKS / 2 && "max-md:hidden",
                cell.future ? "invisible" : SHADE[cell.shade],
                cell.date === today && "outline-2 outline-offset-1 outline-foreground",
              )}
            />
          ))}
        </div>
      </div>
      <div aria-hidden="true" className="flex items-center justify-end gap-1.5 text-[11px] text-muted-foreground-2">
        {m.stats_less()}
        {([0, 2, 4] as DayShade[]).map((shade) => (
          <span key={shade} className={cn("size-2.5 rounded-[3px]", SHADE[shade])} />
        ))}
        {m.stats_more()}
      </div>
    </Card>
  )
}

function TopicRow({ topic, pack, onMap }: { topic: PublicTopic; pack: ContentPack | undefined; onMap: () => void }) {
  const percent = topic.count ? Math.round((topic.known / topic.count) * 100) : 0
  const title = pack ? localized(pack.title) : topic.packId
  return (
    <li className="flex items-center gap-3 rounded-xl border bg-background px-3 py-2.5 md:px-4" data-testid={`profile-topic-${topic.packId}`}>
      <ProgressRing percent={percent} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium">{title}</span>
        <span className="truncate text-xs text-muted-foreground">
          {pack ? `${collectionTitle(pack.collection)} · ` : ""}
          {m.collection_known_of({ known: topic.known, count: topic.count })}
        </span>
      </div>
      {topic.map && (
        <Button variant="outline" onClick={onMap} className="h-9 rounded-[10px] px-2.5 max-md:size-11 max-md:px-0" aria-label={m.profile_open_map({ title })} data-testid={`profile-map-${topic.packId}`}>
          <GlobeIcon aria-hidden="true" />
          <span className="max-md:hidden">{m.profile_map()}</span>
        </Button>
      )}
      {topic.gem > 0 && <Gem tier={topic.gem} size={22} label={gemName(topic.gem)} />}
    </li>
  )
}
