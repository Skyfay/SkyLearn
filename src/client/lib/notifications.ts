import { useEffect } from "react"
import { queryOptions, useQuery } from "@tanstack/react-query"
import { apiFetch } from "@/lib/api"
import { getLocale } from "@/paraglide/runtime.js"
import type { InboxItem, NotificationSettings } from "@shared/notifications"

// Queries of the notification API and the hook that keeps the server's idea of this device's
// time zone and language current (the daily reminder needs both).

export interface Inbox {
  items: InboxItem[]
  unread: number
  context: { timezone: string; locale: string } | null
}

export const inboxQuery = queryOptions({
  queryKey: ["notifications", "inbox"],
  queryFn: async () => {
    const result = await apiFetch<Inbox>("/api/notifications")
    if (result.error) throw new Error(result.error.code)
    return result.data
  },
  refetchInterval: 5 * 60_000,
  refetchOnWindowFocus: true,
})

export interface SettingsResponse {
  settings: Omit<NotificationSettings, "timezone"> & { timezone: string | null }
  push: { available: boolean; publicKey: string | null; subscriptions: number }
}

export const notificationSettingsQuery = queryOptions({
  queryKey: ["notifications", "settings"],
  queryFn: async () => {
    const result = await apiFetch<SettingsResponse>("/api/notifications/settings")
    if (result.error) throw new Error(result.error.code)
    return result.data
  },
})

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
}

/**
 * Loads the inbox for a signed-in user and reports the device's time zone and language when the
 * server has none yet or another language. The server takes the time zone only from the first
 * report, so one chosen in the settings is never overwritten by a device.
 */
export function useInbox(enabled: boolean) {
  const inbox = useQuery({ ...inboxQuery, enabled })
  const context = inbox.data?.context
  const loaded = inbox.isSuccess
  useEffect(() => {
    if (!enabled || !loaded) return
    const locale = getLocale()
    if (context && context.locale === locale) return
    void apiFetch("/api/notifications/context", { body: { timezone: context?.timezone ?? deviceTimeZone() } })
  }, [enabled, loaded, context])
  return inbox
}
