import type { Context } from "hono"
import { Hono } from "hono"
import { z } from "zod"
import {
  CHANNELS,
  DEFAULT_PREFERENCES,
  DEFAULT_QUIET,
  DEFAULT_REMINDER_MINUTE,
  isMinuteOfDay,
  isTimeZone,
  NOTIFICATION_TYPES,
  readPreferences,
} from "@shared/notifications"
import type { AppEnv } from "../app"
import { currentUser, readJson } from "../current-user"
import {
  countSubscriptions,
  deleteAllNotices,
  deleteNotice,
  deleteSubscription,
  findSettings,
  hasSubscription,
  loadInbox,
  markAllRead,
  saveContext,
  saveSettings,
  saveSubscription,
} from "../db/notifications"
import { hitThrottle } from "../db/throttle"
import { requestLocale } from "../i18n"
import { isPushEndpoint, pushConfigured } from "./channels/push-endpoint"
import { notify } from "./service"

// The notification API of the signed-in user.
//
//   GET  /api/notifications                       inbox: the last 50 notices and the unread count
//   POST /api/notifications/read                  mark every notice read
//   POST /api/notifications/delete                { id }  delete one of the user's notices (404 for any other id)
//   POST /api/notifications/clear                 delete every notice of the user
//   GET  /api/notifications/settings              settings (defaults until saved), push availability
//   POST /api/notifications/settings              { timezone, reminderMinute, quietStart, quietEnd, preferences }
//   POST /api/notifications/context               { timezone }  first report sets the time zone; the request's locale always
//   POST /api/notifications/push/subscribe        { endpoint, keys: { p256dh, auth } }
//   POST /api/notifications/push/unsubscribe      { endpoint }
//   POST /api/notifications/push/status           { endpoint }  whether this browser's subscription is stored
//   POST /api/notifications/test                  send a test notice through every channel (5 per hour)

export const notifications = new Hono<AppEnv>()

const MAX_BODY_BYTES = 4 * 1024
const TEST_LIMIT = { count: 5, windowSeconds: 3600 }

const unauthorized = (c: Context<AppEnv>) => c.json({ code: "UNAUTHORIZED" }, 401)
const invalid = (c: Context<AppEnv>) => c.json({ code: "INVALID_BODY" }, 400)

const timezone = z.string().refine(isTimeZone)
const minute = z.number().refine(isMinuteOfDay)
const base64url = (max: number) => z.string().min(16).max(max).regex(/^[A-Za-z0-9_-]+=*$/)
const endpoint = z.string().min(1).max(1024)

const channelFlags = z.object(Object.fromEntries(CHANNELS.map((channel) => [channel, z.boolean()])) as Record<(typeof CHANNELS)[number], z.ZodBoolean>)
const settingsBody = z.strictObject({
  timezone,
  reminderMinute: minute,
  quietStart: minute.nullable(),
  quietEnd: minute.nullable(),
  preferences: z.object(Object.fromEntries(NOTIFICATION_TYPES.map((type) => [type, channelFlags])) as Record<(typeof NOTIFICATION_TYPES)[number], typeof channelFlags>),
})
const subscribeBody = z.object({ endpoint, keys: z.object({ p256dh: base64url(128), auth: base64url(64) }) })
const endpointBody = z.object({ endpoint })
const deleteBody = z.strictObject({ id: z.string().min(1).max(64) })

notifications.get("/", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const [inbox, settings] = await Promise.all([loadInbox(c.var.prisma, user.id), findSettings(c.var.prisma, user.id)])
  return c.json({ ...inbox, context: settings ? { timezone: settings.timezone, locale: settings.locale } : null })
})

notifications.post("/read", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  await markAllRead(c.var.prisma, user.id, new Date())
  return c.json({ ok: true })
})

notifications.post("/delete", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const read = await readJson(c, MAX_BODY_BYTES)
  if ("response" in read) return read.response
  const parsed = deleteBody.safeParse(read.body)
  if (!parsed.success) return invalid(c)
  // Only the user's own notices: someone else's id answers like one that does not exist.
  if (!(await deleteNotice(c.var.prisma, user.id, parsed.data.id))) return c.json({ code: "NOT_FOUND" }, 404)
  return c.json({ ok: true })
})

notifications.post("/clear", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  await deleteAllNotices(c.var.prisma, user.id)
  return c.json({ ok: true })
})

notifications.get("/settings", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const [row, subscriptions] = await Promise.all([findSettings(c.var.prisma, user.id), countSubscriptions(c.var.prisma, user.id)])
  return c.json({
    settings: {
      timezone: row?.timezone ?? null,
      reminderMinute: row?.reminderMinute ?? DEFAULT_REMINDER_MINUTE,
      quietStart: row ? row.quietStart : DEFAULT_QUIET.start,
      quietEnd: row ? row.quietEnd : DEFAULT_QUIET.end,
      preferences: row ? readPreferences(row.preferences) : DEFAULT_PREFERENCES,
    },
    push: { available: pushConfigured(c.env), publicKey: pushConfigured(c.env) ? c.env.VAPID_PUBLIC_KEY : null, subscriptions },
  })
})

notifications.post("/settings", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const read = await readJson(c, MAX_BODY_BYTES)
  if ("response" in read) return read.response
  const parsed = settingsBody.safeParse(read.body)
  if (!parsed.success) return invalid(c)
  const body = parsed.data
  // Both ends or neither: half a quiet period means none.
  const quiet = body.quietStart === null || body.quietEnd === null ? { quietStart: null, quietEnd: null } : { quietStart: body.quietStart, quietEnd: body.quietEnd }
  await saveSettings(c.var.prisma, user.id, {
    timezone: body.timezone,
    locale: requestLocale(c.req.raw),
    reminderMinute: body.reminderMinute,
    ...quiet,
    preferences: JSON.stringify(body.preferences),
  })
  return c.json({ ok: true })
})

notifications.post("/context", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const read = await readJson(c, MAX_BODY_BYTES)
  if ("response" in read) return read.response
  const parsed = z.object({ timezone }).safeParse(read.body)
  if (!parsed.success) return invalid(c)
  await saveContext(c.var.prisma, user.id, parsed.data.timezone, requestLocale(c.req.raw))
  return c.json({ ok: true })
})

notifications.post("/push/subscribe", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  if (!pushConfigured(c.env)) return c.json({ code: "PUSH_UNAVAILABLE" }, 503)
  const read = await readJson(c, MAX_BODY_BYTES)
  if ("response" in read) return read.response
  const parsed = subscribeBody.safeParse(read.body)
  if (!parsed.success) return invalid(c)
  if (!isPushEndpoint(parsed.data.endpoint, c.env)) return c.json({ code: "INVALID_ENDPOINT" }, 422)
  // The epoch the session was checked under, not a fresh read: a recovery that lands while the body
  // is still arriving raises the epoch, and the subscription of the locked-out holder then stays stale.
  await saveSubscription(c.var.prisma, user.id, user.authEpoch, {
    endpoint: parsed.data.endpoint,
    p256dh: parsed.data.keys.p256dh,
    auth: parsed.data.keys.auth,
    userAgent: c.req.header("user-agent")?.slice(0, 256) ?? null,
  })
  return c.json({ ok: true })
})

notifications.post("/push/unsubscribe", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const read = await readJson(c, MAX_BODY_BYTES)
  if ("response" in read) return read.response
  const parsed = endpointBody.safeParse(read.body)
  if (!parsed.success) return invalid(c)
  await deleteSubscription(c.var.prisma, user.id, parsed.data.endpoint)
  return c.json({ ok: true })
})

notifications.post("/push/status", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const read = await readJson(c, MAX_BODY_BYTES)
  if ("response" in read) return read.response
  const parsed = endpointBody.safeParse(read.body)
  if (!parsed.success) return invalid(c)
  return c.json({ subscribed: await hasSubscription(c.var.prisma, user.id, parsed.data.endpoint) })
})

notifications.post("/test", async (c) => {
  const user = await currentUser(c)
  if (!user) return unauthorized(c)
  const limit = await hitThrottle(c.var.prisma, `notify-test:${user.id}`, TEST_LIMIT.count, TEST_LIMIT.windowSeconds)
  if (!limit.allowed) return c.json({ code: "TOO_MANY_REQUESTS", retryAfter: limit.retryAfter }, 429, { "Retry-After": String(limit.retryAfter) })
  const result = await notify(c.env, c.var.prisma, { userId: user.id, type: "test", data: {}, url: "/settings?section=notifications" })
  return c.json(result)
})
