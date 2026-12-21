// https://vitepress.dev/guide/custom-theme
import DefaultTheme from "vitepress/theme"
import type { Theme } from "vitepress"
import Releases from "./Releases.vue"
import "./custom.css"

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    // The changelog page (changelog.md) loads the GitHub releases in the browser.
    app.component("Releases", Releases)
  },
} satisfies Theme
