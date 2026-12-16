import { apiFetch, type ApiError } from "@/lib/api"

// Web Push in the browser: the service worker (public/sw.js), the subscription with the server's
// VAPID key and its registration at /api/notifications/push/*. Each browser (and each installed
// PWA) has its own subscription.

export type PushSupport = "supported" | "unsupported" | "ios-browser"

/** iPhone and iPad (also iPadOS that reports a Mac) */
function isIos(): boolean {
  const ua = navigator.userAgent
  return /iPhone|iPad|iPod/.test(ua) || (ua.includes("Macintosh") && navigator.maxTouchPoints > 1)
}

function isStandalone(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true
}

export function pushSupport(): PushSupport {
  const capable = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
  if (capable) return "supported"
  // Safari on iOS offers push only to a web app added to the home screen.
  return isIos() && !isStandalone() ? "ios-browser" : "unsupported"
}

/** Registers the service worker once per page load; harmless where it is not supported. */
export function registerServiceWorker(): void {
  if (!("serviceWorker" in navigator)) return
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((error) => console.warn("Service worker registration failed", error))
  })
}

async function registration(): Promise<ServiceWorkerRegistration> {
  return (await navigator.serviceWorker.getRegistration("/")) ?? (await navigator.serviceWorker.register("/sw.js", { scope: "/" }))
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== "supported") return null
  const reg = await navigator.serviceWorker.getRegistration("/")
  return (await reg?.pushManager.getSubscription()) ?? null
}

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = base64url.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(base64url.length / 4) * 4, "=")
  const raw = atob(base64)
  const bytes = new Uint8Array(new ArrayBuffer(raw.length))
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i)
  return bytes
}

export type EnableResult = { ok: true } | { ok: false; reason: "denied" | "unsupported" | "failed"; error?: ApiError }

/** Asks for permission, subscribes this browser and stores the subscription on the server. */
export async function enablePush(publicKey: string): Promise<EnableResult> {
  if (pushSupport() !== "supported") return { ok: false, reason: "unsupported" }
  const permission = await Notification.requestPermission()
  if (permission !== "granted") return { ok: false, reason: "denied" }
  try {
    const reg = await registration()
    await navigator.serviceWorker.ready
    let sub = await reg.pushManager.getSubscription()
    // A subscription made with another key (the server's pair changed) cannot be used.
    const key = sub?.options.applicationServerKey
    if (sub && key && !sameKey(new Uint8Array(key), keyBytes(publicKey))) {
      await sub.unsubscribe()
      sub = null
    }
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) })
    const result = await apiFetch("/api/notifications/push/subscribe", { body: sub.toJSON() })
    if (result.error) return { ok: false, reason: "failed", error: result.error }
    return { ok: true }
  } catch (error) {
    console.warn("Push subscription failed", error)
    return { ok: false, reason: "failed" }
  }
}

function sameKey(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index])
}

/** Removes this browser's subscription, on the server and in the browser. */
export async function disablePush(): Promise<void> {
  const sub = await currentSubscription()
  if (!sub) return
  await apiFetch("/api/notifications/push/unsubscribe", { body: { endpoint: sub.endpoint } })
  await sub.unsubscribe().catch(() => undefined)
}

/** Whether this browser's subscription is stored for the signed-in account. */
export async function pushActiveHere(): Promise<boolean> {
  const sub = await currentSubscription()
  if (!sub || Notification.permission !== "granted") return false
  const result = await apiFetch<{ subscribed: boolean }>("/api/notifications/push/status", { body: { endpoint: sub.endpoint } })
  return result.data?.subscribed ?? false
}
