import { readFileSync } from "node:fs"
import path from "node:path"
import { paraglideVitePlugin } from "@inlang/paraglide-js"
import ts from "typescript"
import { defineConfig } from "vite"
import { content } from "./scripts/content/vite-plugin.ts"

// The Node server of the Docker image (src/node/server.ts) as one file, dist/server/index.mjs, with
// every dependency bundled in, so the image needs no node_modules. `pnpm build:server` runs it after
// `pnpm build`, whose dist/client the server serves. The Worker's code is the same; three imports
// change for Node: the Prisma client (runtime "nodejs"), `cloudflare:sockets` (src/node/sockets.ts),
// and wrangler.jsonc's limits, static paths and cron are written in as constants.

const root = import.meta.dirname

/** What src/node/platform.ts reads as __SKYLEARN_WRANGLER__ (WranglerFacts there). */
function wranglerFacts() {
  const parsed = ts.parseConfigFileTextToJson("wrangler.jsonc", readFileSync(path.join(root, "wrangler.jsonc"), "utf8"))
  if (parsed.error) throw new Error("Cannot parse wrangler.jsonc")
  const config = parsed.config
  return {
    runWorkerFirst: config.assets?.run_worker_first ?? ["/*"],
    ratelimits: config.ratelimits ?? [],
    crons: config.triggers?.crons ?? [],
    varNames: Object.keys(config.vars ?? {}),
  }
}

export default defineConfig({
  plugins: [
    content("build"),
    // The same options as in vite.config.ts: the Worker renders mails and notices in every locale.
    paraglideVitePlugin({
      project: "./project.inlang",
      outdir: "./src/client/paraglide",
      emitTsDeclarations: true,
      strategy: ["url", "cookie", "preferredLanguage", "baseLocale"],
    }),
  ],
  define: {
    __SKYLEARN_WRANGLER__: JSON.stringify(wranglerFacts()),
  },
  resolve: {
    alias: [
      { find: "@/paraglide", replacement: path.resolve(root, "src/client/paraglide") },
      { find: "@shared", replacement: path.resolve(root, "src/shared") },
      { find: "cloudflare:sockets", replacement: path.resolve(root, "src/node/sockets.ts") },
      { find: /^\.\/generated\/client$/, replacement: path.resolve(root, "src/worker/db/generated-node/client.ts") },
    ],
  },
  ssr: {
    target: "node",
    noExternal: true,
    resolve: { conditions: ["node", "import", "module", "default"], externalConditions: ["node"] },
  },
  build: {
    ssr: "src/node/server.ts",
    outDir: process.env.SKYLEARN_SERVER_OUT_DIR || "dist/server",
    emptyOutDir: true,
    target: "node24",
    minify: false,
    sourcemap: false,
    copyPublicDir: false,
    rollupOptions: {
      output: { entryFileNames: "index.mjs", codeSplitting: false },
    },
  },
})
