import { buildPushPayload } from "@block65/webcrypto-web-push"
import { localizeUrl } from "../../../client/paraglide/runtime.js"
import { recordPushFailure, recordPushSuccess, usableSubscriptions } from "../../db/notifications"
import { renderNotification } from "../render"
import type { Channel, DeliveryContext, Outgoing } from "../types"
import { isPushEndpoint, pushConfigured } from "./push-endpoint"
import { instanceFromEnv } from "../../html"

// Web Push (RFC 8030) with VAPID (RFC 8292) and aes128gcm payloads (RFC 8291), built with Web
// Crypto by @block65/webcrypto-web-push. Works with every browser's push service, including Safari
// on an iPhone once SkyLearn is added to the home screen (iOS 16.4+).
//
// Keys: VAPID_PUBLIC_KEY (var, the uncompressed public point in base64url; the browser needs it to
// subscribe) and VAPID_PRIVATE_KEY (secret, the private scalar "d" in base64url).
// `pnpm vapid:generate` makes a pair.

/** How long a push service keeps a message for an offline device. */
const TTL_SECONDS: Record<Outgoing["type"], number> = { review_due: 6 * 3600, streak_risk: 4 * 3600, award: 24 * 3600, test: 600 }

const FETCH_TIMEOUT_MS = 10_000

/** What the service worker (public/sw.js) receives. */
export type PushPayload = {
  title: string
  body: string
  url: string
  tag: string
}

export const pushChannel: Channel = {
  id: "push",
  interruptive: true,
  available: pushConfigured,
  async deliver(ctx, notification) {
    const subscriptions = await usableSubscriptions(ctx.prisma, notification.userId)
    if (!subscriptions.length) return "skipped"
    const text = renderNotification(notification, ctx.locale, instanceFromEnv(ctx.env).name)
    const payload: PushPayload = { ...text, url: localizedPath(ctx, notification.url ?? "/dashboard"), tag: notification.type }
    const results = await Promise.all(subscriptions.map((sub) => send(ctx, sub, payload, TTL_SECONDS[notification.type])))
    return results.some(Boolean) ? "sent" : "skipped"
  },
}

/** The canonical path in the notification's locale ("/learn" → "/de/learn"), as Paraglide routes it. */
function localizedPath(ctx: DeliveryContext, path: string): string {
  const url = localizeUrl(new URL(path, ctx.env.APP_URL), { locale: ctx.locale })
  return url.pathname + url.search
}

async function send(
  ctx: DeliveryContext,
  sub: { id: string; endpoint: string; p256dh: string; auth: string },
  payload: PushPayload,
  ttl: number,
): Promise<boolean> {
  if (!isPushEndpoint(sub.endpoint, ctx.env)) {
    await recordPushFailure(ctx.prisma, sub.id, true)
    return false
  }
  // The builder accepts https only; the stand-in push service of a local test instance runs on
  // http (isPushEndpoint allows that only there), so it is built for https and sent to http.
  const target = new URL(sub.endpoint)
  const local = target.protocol === "http:"
  if (local) target.protocol = "https:"
  let request: Awaited<ReturnType<typeof buildPushPayload>>
  try {
    request = await buildPushPayload(
      { data: payload, options: { ttl, urgency: "normal", topic: payload.tag } },
      { endpoint: target.toString(), expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      { subject: `mailto:${ctx.env.MAIL_REPLY_TO}`, publicKey: ctx.env.VAPID_PUBLIC_KEY, privateKey: ctx.env.VAPID_PRIVATE_KEY },
    )
  } catch (error) {
    // The subscription's keys are unusable: that never passes.
    console.error("Push payload failed", { host: target.hostname, error: String(error) })
    await recordPushFailure(ctx.prisma, sub.id, false)
    return false
  }
  let response: Response
  try {
    response = await fetch(sub.endpoint, {
      method: "POST",
      headers: request.headers,
      body: request.body,
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    })
    await response.body?.cancel()
  } catch (error) {
    // No answer: a timeout, the network or this invocation's own limits. None of that says the
    // subscription is gone, so it does not count towards dropping it; refusals below do.
    console.error("Push delivery failed", { host: new URL(sub.endpoint).hostname, error: String(error) })
    return false
  }
  if (response.ok) {
    await recordPushSuccess(ctx.prisma, sub.id, ctx.now)
    return true
  }
  // 404 and 410: the browser dropped the subscription. Everything else may pass.
  console.warn("Push delivery refused", { status: response.status, host: new URL(sub.endpoint).hostname })
  await recordPushFailure(ctx.prisma, sub.id, response.status === 404 || response.status === 410)
  return false
}
