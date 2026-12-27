const fs = require("node:fs")
const path = require("node:path")
const { getDefaultConfig } = require("expo/metro-config")

const mobile = __dirname
const root = path.resolve(mobile, "..")
const shared = path.join(root, "src")

/** Where the shared code and the app find a module by its alias, the longest one first. */
const ALIASES = [
  ["@/paraglide/", path.join(mobile, "src/paraglide/")],
  ["@shared/", path.join(shared, "shared/")],
  ["@/", path.join(shared, "client/")],
  ["~/", path.join(mobile, "src/")],
]

/** Modules of the web app that need a browser or an account, and what the app has in their place. */
const REPLACED = new Map(
  Object.entries({
    "lib/content-source.ts": "content-source.ts",
    "lib/session.ts": "session.ts",
    "lib/api.ts": "api.ts",
    "lib/learning/guest-sessions.ts": "guest-sessions.ts",
    "lib/learning/outbox.ts": "outbox.ts",
  }).map(([from, to]) => [path.join(shared, "client", from), path.join(mobile, "src/web", to)]),
)

const isFile = (file) => fs.existsSync(file) && fs.statSync(file).isFile()

function sourceFile(base) {
  for (const end of ["", ".ts", ".tsx", ".js", ".json", "/index.ts", "/index.tsx"]) if (isFile(base + end)) return base + end
  return null
}

const config = getDefaultConfig(mobile)
config.watchFolders = [shared, path.join(root, "project.inlang")]
config.resolver.nodeModulesPaths = [path.join(mobile, "node_modules")]

const byDefault = config.resolver.resolveRequest
config.resolver.resolveRequest = (context, name, platform) => {
  const resolve = byDefault ?? context.resolveRequest
  if (name === "lucide-react") return { type: "sourceFile", filePath: path.join(mobile, "src/web/lucide-react.ts") }

  const fromShared = context.originModulePath.startsWith(shared + path.sep)
  const alias = ALIASES.find(([start]) => name.startsWith(start))
  const own = context.originModulePath.startsWith(path.join(mobile, "src") + path.sep) || fromShared
  if (own && (alias || (fromShared && name.startsWith(".")))) {
    const base = alias ? alias[1] + name.slice(alias[0].length) : path.resolve(path.dirname(context.originModulePath), name)
    const file = sourceFile(base)
    if (file) return { type: "sourceFile", filePath: REPLACED.get(file) ?? file }
  }
  // The shared code takes its packages from the app, so there is one React.
  if (fromShared && !name.startsWith(".")) return resolve({ ...context, originModulePath: path.join(mobile, "index.ts") }, name, platform)
  return resolve(context, name, platform)
}

module.exports = config
