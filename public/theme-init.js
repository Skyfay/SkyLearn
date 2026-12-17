// Applies the saved theme and accent colour (the user's or the instance's) before React starts.
// Dark is the default. localStorage (key skylearn-theme) holds "light" or "system" otherwise.
try {
  var saved = localStorage.getItem("skylearn-theme")
  var light = saved === "light" || (saved === "system" && !window.matchMedia("(prefers-color-scheme: dark)").matches)
  if (light) document.documentElement.classList.remove("dark")
} catch {
  // Storage blocked: keep the default.
}
// The Worker writes the instance into a meta tag and its accent preset into <html data-accent>;
// a hex accent ("custom") needs its colour set here (src/worker/html.ts, src/client/styles.css).
try {
  var meta = document.querySelector('meta[name="skylearn-instance"]')
  var instance = meta ? JSON.parse(meta.getAttribute("content")) : null
  if (instance && /^#[0-9a-f]{6}$/i.test(instance.accent)) {
    document.documentElement.style.setProperty("--accent-custom", instance.accent)
    document.documentElement.style.setProperty("--accent-custom-foreground", instance.accentForeground || "#ffffff")
  }
} catch {
  // No instance settings: the built-in accent stays.
}
// A preset or an own colour the user picked on this device or with the account (src/client/lib/accent.ts,
// which also sets the text colour on an own colour once the app starts).
try {
  var accent = localStorage.getItem("skylearn-accent")
  if (accent && /^[a-z]+$/.test(accent)) document.documentElement.setAttribute("data-accent", accent)
  else if (accent && /^#[0-9a-f]{6}$/.test(accent)) {
    var rgb = [1, 3, 5].map(function (i) {
      var c = parseInt(accent.slice(i, i + 2), 16) / 255
      return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)
    })
    var lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
    // foregroundFor() in src/shared/instance.ts: white unless near-black contrasts more.
    var white = 1.05 / (lum + 0.05) >= (lum + 0.05) / 0.0534
    document.documentElement.style.setProperty("--accent-custom", accent)
    document.documentElement.style.setProperty("--accent-custom-foreground", white ? "#ffffff" : "#0b0b0d")
    document.documentElement.setAttribute("data-accent", "custom")
  }
} catch {
  // Storage blocked: keep the instance's accent.
}
