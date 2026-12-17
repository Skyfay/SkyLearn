import { useId, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { CopyIcon, EyeIcon, LockIcon, SearchIcon, Share2Icon } from "lucide-react"
import { PROFILE_SECTIONS, type ProfileSection, type ProfileSettings } from "@shared/profile"
import { FormError } from "@/components/auth/auth-shell"
import { ShareDialog } from "@/components/profile/share-dialog"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import type { ApiError } from "@/lib/api"
import { copyText, ownProfileQuery, profilePath, profileUrl, profileUrlPrefix, saveProfileSettings } from "@/lib/profile"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import { Section } from "./section"

// Settings → Public profile (design canvas "Einstellungen · Öffentliches Profil"). Private until
// the main switch is on; then each section can be shown or hidden, and search engines may index
// the page only with their own switch. Every change is saved at once.

const sectionTitle: Record<ProfileSection, () => string> = {
  streak: m.profile_section_streak,
  calendar: m.profile_section_calendar,
  gems: m.profile_section_gems,
  topics: m.profile_section_topics,
  map: m.profile_section_map,
}
const sectionText: Record<ProfileSection, () => string> = {
  streak: m.profile_section_streak_text,
  calendar: m.profile_section_calendar_text,
  gems: m.profile_section_gems_text,
  topics: m.profile_section_topics_text,
  map: m.profile_section_map_text,
}

export function PublicProfileSettings({ username, report }: { username: string | null; report: (error: ApiError | null) => string | null }) {
  const queryClient = useQueryClient()
  const { data, isError } = useQuery(ownProfileQuery)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [sharing, setSharing] = useState(false)

  if (isError) return <FormError>{m.profile_settings_error()}</FormError>
  if (!data) return <p className="text-sm text-muted-foreground">{m.common_loading()}</p>
  const settings = data.settings

  const save = async (next: ProfileSettings) => {
    setError(null)
    queryClient.setQueryData(ownProfileQuery.queryKey, { ...data, settings: next, shareHint: next.enabled ? null : data.shareHint })
    const failure = await saveProfileSettings(next)
    if (failure) {
      setError(report(failure))
      queryClient.setQueryData(ownProfileQuery.queryKey, data)
      return
    }
    if (username) await queryClient.invalidateQueries({ queryKey: ["profile", "public", username] })
  }

  const on = settings.enabled
  const copy = async () => {
    if (username && (await copyText(profileUrl(username)))) {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <>
      {error && <FormError>{error}</FormError>}
      <section
        className={cn("flex items-center justify-between gap-4 rounded-2xl border p-5 shadow-card md:p-6", on ? "border-brand-line bg-brand-soft" : "bg-card")}
        aria-labelledby="profile-main-label"
      >
        <div className="flex flex-col gap-1">
          <span id="profile-main-label" className="font-semibold tracking-tight">
            {m.profile_settings_title()} · <span data-testid="profile-state">{on ? m.profile_public() : m.profile_private()}</span>
          </span>
          <span className="text-[13px] text-muted-foreground">{on ? m.profile_public_note() : m.profile_private_note()}</span>
        </div>
        <Switch checked={on} onCheckedChange={(enabled) => void save({ ...settings, enabled })} aria-labelledby="profile-main-label" data-testid="profile-enabled" />
      </section>

      <Section title={m.profile_link()}>
        <div className="flex gap-2">
          <div className="flex h-11 min-w-0 flex-1 items-center rounded-[10px] border bg-background px-3.5 text-sm">
            <span className="truncate text-muted-foreground">{profileUrlPrefix()}</span>
            <span className="truncate font-medium" data-testid="profile-link-name">
              {username}
            </span>
          </div>
          <Button variant="outline" onClick={copy} className="size-11 rounded-[10px] p-0" aria-label={copied ? m.profile_copied() : m.profile_copy_link()} disabled={!username}>
            <CopyIcon aria-hidden="true" />
          </Button>
        </div>
        <p className="-mt-2 text-xs text-muted-foreground">{m.profile_link_note()}</p>
        {on && username && (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setSharing(true)} className="h-10 rounded-[10px] px-4 font-semibold" data-testid="profile-share-open">
              <Share2Icon aria-hidden="true" />
              {m.profile_share()}
            </Button>
            <Button variant="outline" nativeButton={false} render={<a href={profilePath(username)} target="_blank" rel="noopener" />} className="h-10 rounded-[10px] px-4">
              <EyeIcon aria-hidden="true" />
              {m.profile_view_as_visitor()}
            </Button>
          </div>
        )}
      </Section>

      <Section title={m.profile_visible()} lead={on ? undefined : m.profile_visible_off()}>
        <ul className={cn("flex flex-col divide-y rounded-xl border", !on && "opacity-60")}>
          {PROFILE_SECTIONS.map((section) => {
            const disabled = !on || (section === "map" && !settings.sections.topics)
            return (
              <SwitchRow
                key={section}
                title={sectionTitle[section]()}
                text={section === "map" && !settings.sections.topics ? m.profile_section_map_needs_topics() : sectionText[section]()}
                checked={settings.sections[section]}
                disabled={disabled}
                onChange={(value) => void save({ ...settings, sections: { ...settings.sections, [section]: value } })}
                testId={`profile-section-${section}`}
              />
            )
          })}
        </ul>
      </Section>

      <Section>
        <div className={cn("flex items-start gap-3", !on && "opacity-60")}>
          <SearchIcon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <SwitchRow
            title={m.profile_indexable()}
            text={m.profile_indexable_text()}
            checked={settings.indexable}
            disabled={!on}
            onChange={(indexable) => void save({ ...settings, indexable })}
            testId="profile-indexable"
            bare
          />
        </div>
      </Section>

      <section className="flex flex-col gap-2 rounded-2xl bg-secondary p-5" aria-labelledby="profile-never">
        <h3 id="profile-never" className="flex items-center gap-2 text-[13px] font-semibold">
          <LockIcon aria-hidden="true" className="size-3.5 text-brand-text" />
          {m.profile_never_title()}
        </h3>
        <ul className="list-disc pl-5 text-[13px] leading-relaxed text-muted-foreground">
          <li>{m.profile_never_email()}</li>
          <li>{m.profile_never_answers()}</li>
          <li>{m.profile_never_due()}</li>
          <li>{m.profile_never_times()}</li>
          <li>{m.profile_never_role()}</li>
        </ul>
      </section>

      {username && <ShareDialog open={sharing} onOpenChange={setSharing} username={username} settings={settings} />}
    </>
  )
}

function SwitchRow(props: { title: string; text: string; checked: boolean; disabled: boolean; onChange: (value: boolean) => void; testId: string; bare?: boolean }) {
  const id = useId()
  const content = (
    <>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span id={id} className="text-sm font-medium">
          {props.title}
        </span>
        <span className="text-xs text-muted-foreground">{props.text}</span>
      </div>
      <Switch checked={props.checked && !props.disabled} disabled={props.disabled} onCheckedChange={props.onChange} aria-labelledby={id} data-testid={props.testId} />
    </>
  )
  if (props.bare) return <div className="flex flex-1 items-center justify-between gap-4">{content}</div>
  return <li className="flex items-center justify-between gap-4 px-4 py-3">{content}</li>
}
