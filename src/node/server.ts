// The Node server of the Docker image: runs the same Worker (src/worker/index.ts) outside
// Cloudflare. It gives the Worker what Cloudflare would (src/node/platform.ts): the database as a
// SQLite file behind the D1 API, the static files of the build, the rate limiters and the cron,
// and it answers static paths directly, as Workers static assets do (wrangler.jsonc →
// assets.run_worker_first). Settings come from environment variables, the same names as the vars
// and secrets of wrangler.jsonc (docs/self-hosting/docker.md).

import { mkdirSync } from "node:fs"
import path from "node:path"
import { serve } from "@hono/node-server"
import worker from "../worker/index"
import { NodeD1Database } from "./d1"
import { applyMigrations, migrationsFromFiles } from "./migrate"
import { createPlatform, readServerConfig } from "./platform"

const migrationFiles = import.meta.glob<string>("../../migrations/*.sql", { query: "?raw", import: "default", eager: true })

// Commands: serve (default); migrate only brings the database up to date; vapid prints a new
// key pair for Web Push (VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY), as `pnpm vapid:generate` does.
const command = process.argv[2] ?? "serve"
if (command === "vapid") {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair
  const publicKey = Buffer.from((await crypto.subtle.exportKey("raw", pair.publicKey)) as ArrayBuffer).toString("base64url")
  const { d } = (await crypto.subtle.exportKey("jwk", pair.privateKey)) as JsonWebKey
  console.log(`VAPID_PUBLIC_KEY=${publicKey}\nVAPID_PRIVATE_KEY=${d}`)
  process.exit(0)
}
if (command !== "serve" && command !== "migrate") {
  console.error(`Unknown command ${command}: use serve (default), migrate or vapid`)
  process.exit(2)
}

const config = readServerConfig(process.env, import.meta.dirname)
for (const warning of command === "serve" ? config.warnings : []) console.warn(warning)
if (command === "serve" && config.errors.length) {
  for (const error of config.errors) console.error(error)
  process.exit(1)
}

mkdirSync(path.dirname(config.databasePath), { recursive: true })
const db = new NodeD1Database(config.databasePath)
const applied = db.withConnection((connection) => applyMigrations(connection, migrationsFromFiles(migrationFiles)))
if (applied.length) console.log(`Applied ${applied.length} migration(s): ${applied.join(", ")}`)
if (command === "migrate") {
  console.log(`Database ${config.databasePath} is up to date`)
  db.close()
  process.exit(0)
}

const platform = createPlatform({ config, db, worker })

const server = serve(
  {
    fetch: (request, bindings) => platform.fetch(request, bindings.incoming.socket.remoteAddress),
    port: config.port,
    hostname: config.host,
  },
  (info) => console.log(`SkyLearn${process.env.SKYLEARN_VERSION ? ` ${process.env.SKYLEARN_VERSION}` : ""} listening on ${info.address.includes(":") ? `[${info.address}]` : info.address}:${info.port} (${config.env.APP_URL})`),
)

platform.startScheduler()

let stopping = false
async function stop(signal: string) {
  if (stopping) return
  stopping = true
  console.log(`${signal}: shutting down`)
  platform.stopScheduler()
  await new Promise<void>((resolve) => server.close(() => resolve()))
  await platform.drain(10_000)
  db.close()
  process.exit(0)
}
process.on("SIGTERM", () => void stop("SIGTERM"))
process.on("SIGINT", () => void stop("SIGINT"))
