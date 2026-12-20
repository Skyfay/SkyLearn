import path from "node:path"
import type { Plugin } from "vite"
import type { ContentIndex } from "../../src/shared/learning/upload.ts"
import { formatIssues, runContent } from "./build.ts"

// Used by vite.config.ts (SPA and Worker) and vite.server.config.ts (Node server).
// Validates content/ and writes public/content/, public/flags/, public/images/ and public/figures/ (scripts/content/build.ts).
// `vite build` stops on any problem; `vite dev` reports it, keeps running and rebuilds on change.
// The Worker imports the content index (pack items, exercises, versions) from a virtual module to
// check session uploads, so it always matches the content it ships with.
const CONTENT_INDEX_ID = "virtual:skylearn/content-index"
const RESOLVED_CONTENT_INDEX_ID = `\0${CONTENT_INDEX_ID}`

export function content(command: "serve" | "build"): Plugin {
  const root = path.resolve(import.meta.dirname, "..", "..")
  let index: ContentIndex = { datasets: {}, packs: {} }
  const run = () => {
    const result = runContent({ root, mode: "build", strict: command === "build" })
    if (result.index) index = result.index
    if (result.warnings.length) console.warn(`Content warnings:\n${formatIssues(result.warnings)}`)
    if (result.errors.length) {
      const message = `Content errors:\n${formatIssues(result.errors)}`
      if (command === "build") throw new Error(message)
      console.error(message)
    }
  }
  let built = false
  return {
    name: "skylearn-content",
    buildStart() {
      // Once per run: the client and the Worker build both start here.
      if (built) return
      built = true
      run()
    },
    resolveId(id) {
      if (id === CONTENT_INDEX_ID) return RESOLVED_CONTENT_INDEX_ID
    },
    load(id) {
      if (id === RESOLVED_CONTENT_INDEX_ID) return `export default ${JSON.stringify(index)}`
    },
    configureServer(server) {
      const dir = path.join(root, "content")
      server.watcher.add(dir)
      server.watcher.on("all", (_event, file) => {
        if (!file.startsWith(dir + path.sep) || file.startsWith(path.join(dir, "schemas") + path.sep)) return
        run()
        for (const environment of Object.values(server.environments)) {
          const module = environment.moduleGraph.getModuleById(RESOLVED_CONTENT_INDEX_ID)
          if (module) environment.moduleGraph.invalidateModule(module)
        }
        server.ws.send({ type: "full-reload" })
      })
    },
  }
}
