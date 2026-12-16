import path from "node:path"
import { cloudflare } from "@cloudflare/vite-plugin"
import { paraglideVitePlugin } from "@inlang/paraglide-js"
import tailwindcss from "@tailwindcss/vite"
import { tanstackRouter } from "@tanstack/router-plugin/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// One build for both: the React SPA (src/client) and the Worker (src/worker).
// The Cloudflare plugin reads wrangler.jsonc, builds the Worker and runs it in workerd during `vite dev`.
// CLOUDFLARE_ENV=preview selects the preview Worker at build time.
export default defineConfig({
  plugins: [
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
    cloudflare(),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "src/client"),
      "@shared": path.resolve(import.meta.dirname, "src/shared"),
    },
  },
  build: { outDir: "dist" },
})
