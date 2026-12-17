// After a deploy, a tab that still runs the previous build asks for code chunks that no longer
// exist (or that are not served yet while the new version spreads). Vite reports that as
// `vite:preloadError`; reloading fetches the new index.html with the current chunk names. The
// guard stops a reload loop when the chunk is really missing.
const KEY = "skylearn-stale-build-reload"
const GUARD_MS = 30_000

export function reloadOnStaleBuild(): void {
  window.addEventListener("vite:preloadError", (event) => {
    try {
      const last = Number(sessionStorage.getItem(KEY)) || 0
      if (Date.now() - last < GUARD_MS) return
      sessionStorage.setItem(KEY, String(Date.now()))
    } catch {
      return
    }
    event.preventDefault()
    window.location.reload()
  })
}
