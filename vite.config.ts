import { execFileSync } from "node:child_process"
import { readFileSync } from "node:fs"
import path from "node:path"
import { cloudflare } from "@cloudflare/vite-plugin"
import { paraglideVitePlugin } from "@inlang/paraglide-js"
import tailwindcss from "@tailwindcss/vite"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"
import { content } from "./scripts/content/vite-plugin.ts"

// One build for both: the React SPA (src/client) and the Worker (src/worker).
// The Cloudflare plugin reads wrangler.jsonc, builds the Worker and runs it in workerd during `vite dev`.
// CLOUDFLARE_ENV=preview selects the preview Worker at build time.
// The end-to-end tests (e2e/server.mjs) build and preview with their own Worker config and local D1
// through SKYLEARN_WRANGLER_CONFIG and SKYLEARN_STATE_DIR, so they never touch the dev database, and
// build into SKYLEARN_E2E_OUT_DIR, so their localhost settings never land in dist/.
const e2eConfig = process.env.SKYLEARN_WRANGLER_CONFIG
const e2eState = process.env.SKYLEARN_STATE_DIR
const e2eOutDir = process.env.SKYLEARN_E2E_OUT_DIR

// Version and commit for the admin area (src/shared/build-info.ts). Workers Builds and GitHub Actions
// name the commit in their environment; a local build asks git.
function buildCommit(): string | null {
  const fromCi = process.env.WORKERS_CI_COMMIT_SHA || process.env.GITHUB_SHA
  if (fromCi) return fromCi.slice(0, 7)
  try {
    return execFileSync("git", ["rev-parse", "--short=7", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() || null
  } catch {
    return null
  }
}
// Preloads the Latin cuts of Geist and Geist Mono, which every page uses: without it the text first
// shows in a fallback font and moves when they arrive (layout shift on the start page).
function preloadFonts(): Plugin {
  return {
    name: "skylearn:preload-fonts",
    apply: "build",
    transformIndexHtml(_html, ctx) {
      const files = Object.keys(ctx.bundle ?? {}).filter((file) => /\/geist(-mono)?-latin-wght-normal-[\w-]+\.woff2$/.test(file))
      return files.map((file) => ({ tag: "link", attrs: { rel: "preload", href: `/${file}`, as: "font", type: "font/woff2", crossorigin: "" }, injectTo: "head" }))
    },
  }
}

const appVersion = (JSON.parse(readFileSync(path.join(import.meta.dirname, "package.json"), "utf8")) as { version: string }).version

export default defineConfig(({ command }) => {
  // A build with the test config would carry localhost settings into a deploy.
  if (e2eConfig && command === "build" && !e2eOutDir) {
    throw new Error("SKYLEARN_WRANGLER_CONFIG needs SKYLEARN_E2E_OUT_DIR for a build (e2e/server.mjs sets both)")
  }
  return {
    define: {
      __SKYLEARN_VERSION__: JSON.stringify(appVersion),
      __SKYLEARN_COMMIT__: JSON.stringify(command === "build" ? buildCommit() : null),
    },
    plugins: [
      content(command),
      preloadFonts(),
      paraglideVitePlugin({
        project: "./project.inlang",
        outdir: "./src/client/paraglide",
        emitTsDeclarations: true,
        // URL first (/de/...), then the cookie, then the browser language.
        strategy: ["url", "cookie", "preferredLanguage", "baseLocale"],
      }),
      tanstackRouter({
        target: "react",
        routesDirectory: "./src/client/routes",
        generatedRouteTree: "./src/client/routeTree.gen.ts",
        autoCodeSplitting: true,
      }),
      react(),
      tailwindcss(),
      cloudflare(e2eConfig ? { configPath: e2eConfig, persistState: e2eState ? { path: e2eState } : true } : undefined),
    ],
    resolve: {
      alias: {
        "@": path.resolve(import.meta.dirname, "src/client"),
        "@shared": path.resolve(import.meta.dirname, "src/shared"),
      },
    },
    build: { outDir: (e2eConfig && e2eOutDir) || "dist" },
  }
})
