import { useEffect, useMemo, useState, type ReactNode } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { FormError } from "@/components/auth/auth-shell"
import { Section, StatusPill } from "@/components/settings/section"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { apiFetch, type ApiError } from "@/lib/api"
import { inboxQuery, notificationSettingsQuery, deviceTimeZone, type SettingsResponse } from "@/lib/notifications"
import { disablePush, enablePush, pushActiveHere, pushSupport } from "@/lib/push"
import { cn } from "@/lib/utils"
import { m } from "@/paraglide/messages.js"
import {
  CHANNELS,
  DEFAULT_QUIET,
  formatMinute,
  inQuietHours,
  MINUTE_STEP,
  MINUTES_PER_DAY,
  NOTIFICATION_TYPES,
  type ChannelId,
  type NotificationSettings,
  type NotificationType,
} from "@shared/notifications"
import { brand } from "@/lib/instance"
import { ScrollArea } from "@/components/ui/scroll-area"

// Settings of the notification service: push on this device, which notice goes where, the daily
// reminder time, quiet hours and the time zone. Every change is saved at once.

type Report = (error: ApiError | null) => string | null

const typeLabel: Record<NotificationType, () => string> = {
  review_due: m.notify_type_review_due,
  streak_risk: m.notify_type_streak_risk,
  award: m.notify_type_award,
}
const typeHint: Record<NotificationType, () => string> = {
  review_due: m.notify_type_review_due_hint,
  streak_risk: m.notify_type_streak_risk_hint,
  award: m.notify_type_award_hint,
}
const channelLabel: Record<ChannelId, () => string> = { in_app: m.notify_channel_in_app, push: m.notify_channel_push }

const selectClass =
  "h-10 rounded-[10px] border border-input bg-card px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50"

const MINUTES = Array.from({ length: MINUTES_PER_DAY / MINUTE_STEP }, (_, i) => i * MINUTE_STEP)

export function NotificationsSection({ report }: { report: Report }) {
  const query = useQuery(notificationSettingsQuery)
  if (!query.data) return null
  return <NotificationsForm data={query.data} report={report} />
}

function NotificationsForm({ data, report }: { data: SettingsResponse; report: Report }) {
  const queryClient = useQueryClient()
  const [settings, setSettings] = useState<NotificationSettings>({ ...data.settings, timezone: data.settings.timezone ?? deviceTimeZone() })
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const save = async (next: NotificationSettings) => {
    setSettings(next)
    setSaved(false)
    setError(null)
    const result = await apiFetch("/api/notifications/settings", { body: next })
    if (result.error) return setError(report(result.error))
    setSaved(true)
    queryClient.setQueryData<SettingsResponse>(notificationSettingsQuery.queryKey, (old) => old && { ...old, settings: next })
  }

  const toggle = (type: NotificationType, channel: ChannelId, value: boolean) =>
    void save({ ...settings, preferences: { ...settings.preferences, [type]: { ...settings.preferences[type], [channel]: value } } })

  const quietOn = settings.quietStart !== null && settings.quietEnd !== null
  const reminderQuiet = inQuietHours(settings.reminderMinute, settings.quietStart, settings.quietEnd)
  const device = deviceTimeZone()

  return (
    <Section>
      <PushControl data={data} report={report} />

      <ScrollArea orientation="horizontal">
        <table className="w-full text-sm" data-testid="notification-matrix">
          <thead>
            <tr className="text-left text-[12px] text-muted-foreground">
              <th className="pb-2 font-normal" />
              {CHANNELS.map((channel) => (
                <th key={channel} className="w-16 pb-2 text-center font-normal">
                  {channelLabel[channel]()}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {NOTIFICATION_TYPES.map((type) => (
              <tr key={type} className="border-t">
                <td className="py-2.5 pr-3">
                  <div className="font-medium">{typeLabel[type]()}</div>
                  <div className="text-[12px] text-muted-foreground">{typeHint[type]()}</div>
                </td>
                {CHANNELS.map((channel) => (
                  <td key={channel} className="text-center">
                    <span className="inline-grid size-11 place-items-center">
                      <Checkbox
                        checked={settings.preferences[type][channel]}
                        disabled={channel === "push" && !data.push.available}
                        onCheckedChange={(checked) => toggle(type, channel, checked === true)}
                        aria-label={`${typeLabel[type]()}: ${channelLabel[channel]()}`}
                        data-testid={`pref-${type}-${channel}`}
                      />
                    </span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollArea>

      <div className="grid gap-4 sm:grid-cols-2">
        <Labeled id="reminder-time" label={m.settings_reminder_time()}>
          <TimeSelect id="reminder-time" value={settings.reminderMinute} onChange={(value) => void save({ ...settings, reminderMinute: value })} />
        </Labeled>
        <Labeled id="timezone" label={m.settings_timezone()}>
          <TimeZoneSelect id="timezone" value={settings.timezone} onChange={(timezone) => void save({ ...settings, timezone })} />
          {settings.timezone !== device && (
            <button type="button" className="self-start text-[12px] text-brand-text hover:underline" onClick={() => void save({ ...settings, timezone: device })}>
              {m.settings_timezone_use_device()} ({device})
            </button>
          )}
        </Labeled>
      </div>

      <div className="flex flex-col gap-3">
        <label className="flex items-center gap-2.5 text-sm font-medium">
          <Checkbox
            checked={quietOn}
            onCheckedChange={(checked) =>
              void save({ ...settings, quietStart: checked === true ? DEFAULT_QUIET.start : null, quietEnd: checked === true ? DEFAULT_QUIET.end : null })
            }
            data-testid="quiet-toggle"
          />
          {m.settings_quiet_enabled()}
        </label>
        <p className="-mt-1 text-[12px] text-muted-foreground">{m.settings_quiet_hours_lead()}</p>
        {quietOn && (
          <div className="grid grid-cols-2 gap-4">
            <Labeled id="quiet-from" label={m.settings_quiet_from()}>
              <TimeSelect id="quiet-from" value={settings.quietStart!} onChange={(value) => void save({ ...settings, quietStart: value })} />
            </Labeled>
            <Labeled id="quiet-to" label={m.settings_quiet_to()}>
              <TimeSelect id="quiet-to" value={settings.quietEnd!} onChange={(value) => void save({ ...settings, quietEnd: value })} />
            </Labeled>
          </div>
        )}
        {reminderQuiet && <p className="text-[12px] text-warning">{m.settings_reminder_in_quiet()}</p>}
      </div>

      <FormError>{error}</FormError>
      <p className={cn("text-[12px] text-success", !saved && "invisible")} aria-live="polite">
        {m.settings_saved()}
      </p>
    </Section>
  )
}

function Labeled({ id, label, children }: { id: string; label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium">
        {label}
      </label>
      {children}
    </div>
  )
}

function TimeSelect({ id, value, onChange }: { id: string; value: number; onChange: (value: number) => void }) {
  return (
    <select id={id} className={cn(selectClass, "font-mono")} value={value} onChange={(event) => onChange(Number(event.target.value))}>
      {MINUTES.map((minute) => (
        <option key={minute} value={minute}>
          {formatMinute(minute)}
        </option>
      ))}
    </select>
  )
}

function TimeZoneSelect({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const zones = useMemo(() => {
    const list = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : []
    return list.includes(value) ? list : [value, ...list]
  }, [value])
  return (
    <select id={id} className={selectClass} value={value} onChange={(event) => onChange(event.target.value)}>
      {zones.map((zone) => (
        <option key={zone} value={zone}>
          {zone.replace(/_/g, " ")}
        </option>
      ))}
    </select>
  )
}

/** Push on this browser: state, switch, platform hints and the test button. */
function PushControl({ data, report }: { data: SettingsResponse; report: Report }) {
  const queryClient = useQueryClient()
  const support = pushSupport()
  const [active, setActive] = useState<boolean | null>(null)
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    if (support !== "supported" || !data.push.available) return setActive(false)
    let live = true
    void pushActiveHere().then((value) => live && setActive(value))
    return () => {
      live = false
    }
  }, [support, data.push.available])

  const turnOn = async () => {
    if (!data.push.publicKey) return
    setBusy(true)
    setProblem(null)
    const result = await enablePush(data.push.publicKey)
    setBusy(false)
    if (result.ok) return setActive(true)
    setProblem(result.reason === "denied" ? m.settings_push_denied(brand) : result.reason === "unsupported" ? m.settings_push_unsupported() : report(result.error ?? null))
  }

  const turnOff = async () => {
    setBusy(true)
    await disablePush()
    setBusy(false)
    setActive(false)
  }

  const test = async () => {
    setNotice(null)
    setProblem(null)
    const result = await apiFetch<{ sent: ChannelId[] }>("/api/notifications/test", { body: {} })
    if (result.error) return setProblem(report(result.error))
    setNotice(result.data.sent.includes("push") ? m.settings_push_test_sent() : m.settings_push_test_inbox())
    void queryClient.invalidateQueries({ queryKey: inboxQuery.queryKey })
  }

  let hint: string | null = null
  if (!data.push.available) hint = m.settings_push_unavailable()
  else if (support === "ios-browser") hint = m.settings_push_ios(brand)
  else if (support === "unsupported") hint = m.settings_push_unsupported()
  else if (typeof Notification !== "undefined" && Notification.permission === "denied" && !active) hint = m.settings_push_denied(brand)

  return (
    <div className="flex flex-col gap-3 rounded-xl border bg-background/40 p-4" data-testid="push-control">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-sm font-medium">{m.settings_push()}</div>
          <p className="mt-0.5 text-[12px] text-muted-foreground">{m.settings_push_lead()}</p>
        </div>
        <StatusPill active={active === true}>{active ? m.settings_push_on() : m.settings_push_off()}</StatusPill>
      </div>
      {hint && <p className="text-[12.5px] text-muted-foreground">{hint}</p>}
      <FormError>{problem}</FormError>
      {notice && (
        <p className="text-[12.5px] text-success" aria-live="polite">
          {notice}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {data.push.available && support === "supported" && active !== null && (
          <Button
            variant={active ? "outline" : "default"}
            className="h-10"
            disabled={busy}
            onClick={() => void (active ? turnOff() : turnOn())}
            data-testid="push-toggle"
          >
            {active ? m.settings_push_disable() : m.settings_push_enable()}
          </Button>
        )}
        <Button variant="outline" className="h-10" onClick={() => void test()} data-testid="notification-test">
          {m.settings_push_test()}
        </Button>
      </div>
    </div>
  )
}
