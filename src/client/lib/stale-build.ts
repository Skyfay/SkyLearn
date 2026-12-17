// After a deploy, a tab that still runs the previous build asks for code chunks that no longer
// exist (or that are not served yet while the new version spreads). Vite reports that as
// `vite:preloadError`; public/asset-recovery.js refreshes the failed file and reloads the page,
// which picks up the current index.html and chunk names, with a limit against reload loops.
declare global {
  interface Window {
    skylearnRecoverAssets?: (url?: string) => boolean
  }
}

export function reloadOnStaleBuild(): void {
  window.addEventListener("vite:preloadError", (event) => {
    const message = event.payload instanceof Error ? event.payload.message : String(event.payload ?? "")
    const url = /(https?:\/\/\S+|\/assets\/\S+)/.exec(message)?.[1]
    if (window.skylearnRecoverAssets?.(url ? new URL(url, location.origin).href : undefined)) event.preventDefault()
  })
}
