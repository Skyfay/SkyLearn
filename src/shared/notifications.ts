// Notification types, channels and settings shared by the Worker (which sends) and the SPA (which
// shows the inbox and the settings). Adding a type or a channel starts here: a type needs its
// texts in messages/*.json (notify_<type>_title / _body), a channel a provider in
// src/worker/notifications/channels/.

export const NOTIFICATION_TYPES = ["review_due", "streak_risk", "award"] as const
export type NotificationType = (typeof NOTIFICATION_TYPES)[number]

/** "test" is sent only on request from the settings page and has no switch of its own. */
export type AnyNotificationType = NotificationType | "test"

export const CHANNELS = ["in_app", "push"] as const
export type ChannelId = (typeof CHANNELS)[number]

export type Preferences = Record<NotificationType, Record<ChannelId, boolean>>

/** What a type does when the user has not chosen: reminders everywhere, awards only in the app. */
export const DEFAULT_PREFERENCES: Preferences = {
  review_due: { in_app: true, push: true },
  streak_risk: { in_app: true, push: true },
  award: { in_app: true, push: false },
}

/** Stored preferences (JSON, possibly partial or from an older version) merged over the defaults. */
export function readPreferences(json: string | null | undefined): Preferences {
  let stored: unknown
  try {
    stored = json ? JSON.parse(json) : null
  } catch {
    stored = null
  }
  const out = structuredClone(DEFAULT_PREFERENCES)
  if (!stored || typeof stored !== "object") return out
  for (const type of NOTIFICATION_TYPES) {
    const entry = (stored as Record<string, unknown>)[type]
    if (!entry || typeof entry !== "object") continue
    for (const channel of CHANNELS) {
      const value = (entry as Record<string, unknown>)[channel]
      if (typeof value === "boolean") out[type][channel] = value
    }
  }
  return out
}

export interface NotificationSettings {
  timezone: string
  reminderMinute: number
  quietStart: number | null
  quietEnd: number | null
  preferences: Preferences
}

export const DEFAULT_REMINDER_MINUTE = 18 * 60
export const DEFAULT_QUIET = { start: 22 * 60, end: 7 * 60 }

/** Reminder times are chosen in steps of the cron interval. */
export const MINUTE_STEP = 15

export const MINUTES_PER_DAY = 24 * 60

export function isMinuteOfDay(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value < MINUTES_PER_DAY && value % MINUTE_STEP === 0
}

/** Whether the runtime knows an IANA time zone name. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || value.length === 0 || value.length > 64) return false
  try {
    new Intl.DateTimeFormat("en", { timeZone: value })
    return true
  } catch {
    return false
  }
}

export interface LocalTime {
  /** YYYY-MM-DD */
  date: string
  /** Minute of the day, 0–1439. */
  minute: number
}

/** Date and minute of the day of a moment in a time zone. */
export function localTime(ms: number, timeZone: string): LocalTime {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(ms))
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "00"
  return { date: `${get("year")}-${get("month")}-${get("day")}`, minute: Number(get("hour")) * 60 + Number(get("minute")) }
}

/** Whether a minute of the day lies in the quiet hours; they may span midnight (22:00–07:00). */
export function inQuietHours(minute: number, start: number | null, end: number | null): boolean {
  if (start === null || end === null || start === end) return false
  return start < end ? minute >= start && minute < end : minute >= start || minute < end
}

/** How late a reminder may still go out when the cron missed its slot. */
export const REMINDER_GRACE_MINUTES = 120

/**
 * Whether the daily reminder is due: its time has come today, not more than the grace period ago
 * (so moving the time to the morning in the evening does not send it at once), and it has not run
 * today. A reminder late in the evening does not carry over past midnight.
 */
export function reminderDue(now: LocalTime, reminderMinute: number, lastReminderOn: string | null): boolean {
  return now.minute >= reminderMinute && now.minute < reminderMinute + REMINDER_GRACE_MINUTES && lastReminderOn !== now.date
}

/** "18:30" for a minute of the day. */
export function formatMinute(minute: number): string {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
}

/** An item of the in-app inbox as the API sends it. */
export interface InboxItem {
  id: string
  type: AnyNotificationType
  data: Record<string, string | number>
  url: string | null
  createdAt: number
  read: boolean
}
