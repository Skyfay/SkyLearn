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
// A preset the user picked on this device or with the account (src/client/lib/accent.ts).
try {
  var accent = localStorage.getItem("skylearn-accent")
  if (accent && /^[a-z]+$/.test(accent)) document.documentElement.setAttribute("data-accent", accent)
} catch {
  // Storage blocked: keep the instance's accent.
}
