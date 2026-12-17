import { m } from "@/paraglide/messages.js"

type Browser = "Edge" | "Firefox" | "Chrome" | "Safari"
type System = "iOS" | "iPadOS" | "Android" | "macOS" | "Windows" | "Linux"

function browserOf(userAgent: string): Browser | null {
  if (/Edg\//.test(userAgent)) return "Edge"
  if (/Firefox\/|FxiOS\//.test(userAgent)) return "Firefox"
  if (/Chrome\/|CriOS\//.test(userAgent)) return "Chrome"
  if (/Safari\//.test(userAgent)) return "Safari"
  return null
}

function systemOf(userAgent: string): System | null {
  if (/iPad/.test(userAgent)) return "iPadOS"
  if (/iPhone/.test(userAgent)) return "iOS"
  if (/Android/.test(userAgent)) return "Android"
  if (/Mac OS X/.test(userAgent)) return "macOS"
  if (/Windows/.test(userAgent)) return "Windows"
  if (/Linux/.test(userAgent)) return "Linux"
  return null
}

/** Short description of a signed-in device from its user agent ("Chrome · macOS"), without a parsing library. */
export function describeDevice(userAgent: string | null | undefined): string {
  if (!userAgent) return m.settings_sessions_unknown()
  const system = systemOf(userAgent)
  return [browserOf(userAgent), system === "iPadOS" ? "iOS" : system].filter(Boolean).join(" · ") || m.settings_sessions_unknown()
}

/** A name for a new passkey that says where it lives, such as "Windows PC · Chrome". */
export function suggestPasskeyName(userAgent: string = navigator.userAgent): string {
  const system = systemOf(userAgent)
  const device = system
    ? { iOS: "iPhone", iPadOS: "iPad", Android: m.device_android(), macOS: "Mac", Windows: m.device_windows(), Linux: m.device_linux() }[system]
    : null
  return [device, browserOf(userAgent)].filter(Boolean).join(" · ") || m.settings_passkey_unnamed()
}
