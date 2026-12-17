// Dark is the default. localStorage (key skylearn-theme) holds "light" or "system" otherwise; this
// applies it before React starts.
try {
  var saved = localStorage.getItem("skylearn-theme")
  var light = saved === "light" || (saved === "system" && !window.matchMedia("(prefers-color-scheme: dark)").matches)
  if (light) document.documentElement.classList.remove("dark")
} catch {
  // Storage blocked: keep the default.
}
