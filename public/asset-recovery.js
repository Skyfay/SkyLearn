// Recovers a page whose build files failed to load. Right after a deploy, a request can reach a
// copy of the app that does not have the new files yet; the browser then keeps that failure. This
// reloads the failed file past the browser cache and then the page, at most three times a minute,
// with a short pause so the deploy can spread. Loaded before the app, so it also covers the entry
// script and stylesheet; src/client/lib/stale-build.ts hands it failed dynamic imports.
;(function () {
  var KEY = "skylearn-asset-recovery"
  var DELAYS = [0, 2000, 5000]

  function recover(url) {
    var state
    try {
      state = JSON.parse(sessionStorage.getItem(KEY) || "null")
      var now = Date.now()
      if (!state || now - state.at > 60000) state = { at: now, tries: 0 }
      if (state.tries >= DELAYS.length) return false
      state.tries++
      sessionStorage.setItem(KEY, JSON.stringify(state))
    } catch (e) {
      return false
    }
    var delay = DELAYS[state.tries - 1]
    var refresh = url ? fetch(url, { cache: "reload" }).catch(function () {}) : Promise.resolve()
    refresh.then(function () {
      setTimeout(function () {
        location.reload()
      }, delay)
    })
    return true
  }

  window.skylearnRecoverAssets = recover
  window.addEventListener(
    "error",
    function (event) {
      var target = event.target
      if (!target || target === window) return
      var url = target.src || target.href
      if (typeof url === "string" && url.indexOf(location.origin + "/assets/") === 0) recover(url)
    },
    true,
  )
})()
