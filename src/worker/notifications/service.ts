import { inQuietHours, localTime, readPreferences, type ChannelId } from "@shared/notifications"
import type { PrismaClient } from "../db/client"
import { findSettings, type SettingRow } from "../db/notifications"
import type { Channel, Outgoing } from "./types"

// The one place that decides whether and where a notification goes. Callers (the daily reminder
// in the cron, the session upload, the test button) describe what happened; the service checks
// the user's settings and quiet hours and hands it to each channel. A failing channel never
// stops the others.

export interface NotifyOptions {
  now?: Date
  /** Settings already loaded by the caller (the cron), to save a query. */
  settings?: SettingRow | null
  /** Channels to use instead of all (tests). */
  channels?: readonly Channel[]
}

export interface NotifyResult {
  /** Channels that reached the user. */
  sent: ChannelId[]
}

export async function notify(env: Env, prisma: PrismaClient, notification: Outgoing, options: NotifyOptions = {}): Promise<NotifyResult> {
  const now = options.now ?? new Date()
  const settings = options.settings !== undefined ? options.settings : await findSettings(prisma, notification.userId)
  const preferences = readPreferences(settings?.preferences)
  const timezone = settings?.timezone ?? "UTC"
  const quiet = inQuietHours(localTime(now.getTime(), timezone).minute, settings?.quietStart ?? null, settings?.quietEnd ?? null)
  const locale = settings?.locale === "de" ? "de" : "en"
  const test = notification.type === "test"

  // Loaded on use, so unit tests with their own channels need no translations.
  const channels = options.channels ?? (await import("./channels")).channels
  const sent: ChannelId[] = []
  for (const channel of channels) {
    if (!test && !preferences[notification.type as Exclude<Outgoing["type"], "test">][channel.id]) continue
    // A test asks for every channel, but a test push is only for a device that wants pushes.
    if (channel.interruptive && quiet && !test) continue
    if (!channel.available(env)) continue
    try {
      if ((await channel.deliver({ env, prisma, locale, now }, notification)) === "sent") sent.push(channel.id)
    } catch (error) {
      console.error("Notification channel failed", { channel: channel.id, type: notification.type, error: String(error) })
    }
  }
  return { sent }
}
