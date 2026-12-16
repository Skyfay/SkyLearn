import path from "node:path"
import { formatIssues, runContent, type Mode } from "./build.ts"

// pnpm content:check | content:update | content:build (see build.ts)

const mode = process.argv[2] as Mode
if (!["check", "update", "build"].includes(mode)) {
  console.error("usage: node scripts/content/cli.ts check|update|build")
  process.exit(2)
}

const root = path.resolve(import.meta.dirname, "../..")
const result = runContent({ root, mode })

if (result.warnings.length) console.warn(`Content warnings:\n${formatIssues(result.warnings)}`)
if (result.errors.length) {
  console.error(`Content errors:\n${formatIssues(result.errors)}`)
  process.exit(1)
}
const packs = result.content?.packs.length ?? 0
const datasets = Object.keys(result.content?.datasets ?? {}).length
if (mode === "update") {
  console.log(result.written.length ? `Updated:\n${result.written.map((file) => `  ${file}`).join("\n")}` : "Lock and schemas are up to date.")
} else {
  console.log(`Content OK: ${datasets} dataset${datasets === 1 ? "" : "s"}, ${packs} pack${packs === 1 ? "" : "s"}${mode === "build" ? `, ${result.written.length} files written` : ""}.`)
}
