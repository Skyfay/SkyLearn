// What a user agent says about the browser and the system, without a parsing library. Good enough
// to name a device to its owner ("Chrome 131", "macOS"); never used to decide anything.

export type Browser = "Edge" | "Firefox" | "Chrome" | "Safari"
export type System = "iOS" | "iPadOS" | "Android" | "macOS" | "Windows" | "Linux"

export function browserOf(userAgent: string): Browser | null {
  if (/Edg(e|A|iOS)?\//.test(userAgent)) return "Edge"
  if (/Firefox\/|FxiOS\//.test(userAgent)) return "Firefox"
  if (/Chrome\/|CriOS\//.test(userAgent)) return "Chrome"
  if (/Safari\//.test(userAgent)) return "Safari"
  return null
}

export function systemOf(userAgent: string): System | null {
  if (/iPad/.test(userAgent)) return "iPadOS"
  if (/iPhone|iPod/.test(userAgent)) return "iOS"
  if (/Android/.test(userAgent)) return "Android"
  if (/Mac OS X|Macintosh/.test(userAgent)) return "macOS"
  if (/Windows/.test(userAgent)) return "Windows"
  if (/Linux|X11/.test(userAgent)) return "Linux"
  return null
}

/** Major version of the browser, if the user agent carries one. */
export function browserVersionOf(userAgent: string): string | null {
  const patterns: Record<Browser, RegExp> = {
    Edge: /Edg(?:e|A|iOS)?\/(\d+)/,
    Firefox: /(?:Firefox|FxiOS)\/(\d+)/,
    Chrome: /(?:Chrome|CriOS)\/(\d+)/,
    Safari: /Version\/(\d+(?:\.\d+)?)/,
  }
  const browser = browserOf(userAgent)
  return browser ? (userAgent.match(patterns[browser])?.[1] ?? null) : null
}

/**
 * Version of the system where browsers still report it: iOS, iPadOS and Android. Desktop browsers
 * freeze theirs (every Mac says 10.15, every Windows 10), so a version there would be wrong.
 */
export function systemVersionOf(userAgent: string): string | null {
  const system = systemOf(userAgent)
  if (system === "iOS" || system === "iPadOS") return userAgent.match(/OS (\d+)(?:_(\d+))?/)?.slice(1).filter(Boolean).join(".") ?? null
  if (system === "Android") {
    const version = userAgent.match(/Android (\d+(?:\.\d+)?)/)?.[1] ?? null
    // Chrome's reduced user agent always says "Android 10; K".
    return version === "10" && /; K\)/.test(userAgent) ? null : version
  }
  return null
}
