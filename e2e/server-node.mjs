// The app instances of the end-to-end tests on the Node server of the Docker image (src/node), for
// SKYLEARN_E2E_TARGET "node" (processes of dist/server/index.mjs) and "docker" (containers of the
// image). Started by e2e/server.mjs after the stand-ins: the main instance on APP_PORT and one per
// MAIL_INSTANCES entry, each with its own SQLite file in e2e/.output/state*/skylearn.db, which the
// server's `migrate` command creates and e2e/fixtures.ts reads and changes directly.

import { spawn, spawnSync } from "node:child_process"
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { APP_PORT, MAIL_INSTANCES, MOCK_MAIL_API_KEY, MOCK_MAIL_PORT, MOCK_SMTP_PORT, TARGET } from "./env.mjs"

const IMAGE = process.env.SKYLEARN_E2E_IMAGE || "skylearn:e2e"

/** The first account of an instance becomes admin; a finished placeholder admin takes that place. */
const SEED = `INSERT OR IGNORE INTO "user" ("id", "name", "email", "email_verified", "onboarding_completed", "role", "created_at", "updated_at") VALUES ('e2e-first-user', '', 'first-user@e2e.invalid', true, true, 'admin', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`

function run(command, args, options, what) {
  const result = spawnSync(command, args, { stdio: ["ignore", "pipe", "pipe"], ...options })
  if (result.status !== 0) {
    process.stderr.write(result.stdout ?? "")
    process.stderr.write(result.stderr ?? "")
    throw new Error(`${what} failed`)
  }
}

async function waitForHealth(url, what) {
  for (let i = 0; i < 600; i++) {
    try {
      if ((await fetch(`${url}/api/health`)).ok) return
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 200))
  }
  throw new Error(`${what} did not start`)
}

/** wrangler.jsonc's vars as environment variables (objects and lists as JSON). */
function asEnvironment(vars) {
  return Object.fromEntries(Object.entries(vars).map(([name, value]) => [name, typeof value === "string" ? value : JSON.stringify(value)]))
}

export async function startNodeInstances({ root, out, vars, secrets }) {
  const builtServer = path.join(out, "dist", "server", "index.mjs")
  if (TARGET === "node") {
    // The Cloudflare plugin points .wrangler/deploy/config.json at every build's output; a later
    // deploy from this checkout must not pick up the test build, so the file comes back afterwards.
    const deployConfig = path.join(root, ".wrangler", "deploy", "config.json")
    const previous = existsSync(deployConfig) ? readFileSync(deployConfig) : null
    try {
      run("pnpm", ["exec", "vite", "build", "--logLevel", "warn", "--outDir", path.join(out, "dist")], { cwd: root }, "Building the app")
    } finally {
      if (previous) writeFileSync(deployConfig, previous)
      else rmSync(deployConfig, { force: true })
    }
    run("pnpm", ["exec", "vite", "build", "--config", "vite.server.config.ts", "--logLevel", "warn"], { cwd: root, env: { ...process.env, SKYLEARN_SERVER_OUT_DIR: path.dirname(builtServer) } }, "Building the Node server")
  } else if (!process.env.SKYLEARN_E2E_IMAGE) {
    run("docker", ["build", "--tag", IMAGE, "."], { cwd: root, stdio: ["ignore", "inherit", "inherit"] }, "Building the Docker image")
  }

  const common = {
    ...asEnvironment(vars),
    ...Object.fromEntries(secrets.map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)])),
    // The tests give each client its own address in this header (e2e/fixtures.ts).
    CLIENT_IP_HEADER: "cf-connecting-ip",
    // /cdn-cgi/local/scheduled, as in workerd (notifications.spec.ts runs the cron through it).
    SKYLEARN_TEST_SCHEDULED: "true",
  }
  const smtp = { MAIL_PROVIDER: "smtp", SMTP_HOST: "localhost", SMTP_PORT: String(MOCK_SMTP_PORT), SMTP_SECURITY: "none" }
  const instances = [
    // Cloudflare's send_email binding only exists in workerd; the main instance mails through the SMTP stand-in.
    { name: "main", port: APP_PORT, state: "state", env: smtp, log: "dev.log" },
    ...Object.entries(MAIL_INSTANCES).map(([name, { port }]) => ({
      name,
      port,
      state: `state-${name}`,
      log: `${name}.log`,
      env: {
        smtp,
        resend: { MAIL_PROVIDER: "resend", MAIL_API_URL: `http://localhost:${MOCK_MAIL_PORT}/emails`, MAIL_API_KEY: MOCK_MAIL_API_KEY },
        none: { MAIL_PROVIDER: "none", GUEST_MODE: "false" },
      }[name],
    })),
  ]

  if (TARGET === "docker") {
    // Playwright may end this process without a signal it can handle; containers of an earlier run
    // that were left behind would still hold the ports.
    const stale = spawnSync("docker", ["ps", "--all", "--quiet", "--filter", "label=skylearn-e2e"], { encoding: "utf8" }).stdout.trim()
    if (stale) spawnSync("docker", ["rm", "--force", ...stale.split(/\s+/)], { stdio: "ignore" })
  }

  const stops = []
  process.on("exit", () => stops.forEach((stop) => stop()))
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => process.exit(0))

  // The extra instances first: Playwright starts the tests once the main one answers.
  for (const instance of [...instances.slice(1), instances[0]]) {
    const stateDir = path.join(out, instance.state)
    mkdirSync(stateDir, { recursive: true })
    const env = { ...common, ...instance.env, APP_URL: `http://localhost:${instance.port}`, PORT: String(instance.port), HOST: "localhost" }
    const log = createWriteStream(path.join(out, instance.log))
    const container = `skylearn-e2e-${process.pid}-${instance.name}`
    // Host network: the container reaches the stand-ins on localhost and serves on the host's port.
    const uid = typeof process.getuid === "function" ? `${process.getuid()}:${process.getgid()}` : null
    const start = (args) =>
      TARGET === "node"
        ? spawn(process.execPath, [builtServer, ...args], {
            cwd: root,
            env: { ...process.env, ...env, DATABASE_PATH: path.join(stateDir, "skylearn.db"), STATIC_DIR: path.join(out, "dist", "client") },
            stdio: ["ignore", "pipe", "pipe"],
          })
        : spawn(
            "docker",
            [
              "run", "--rm", "--name", container, "--label", "skylearn-e2e", "--network", "host",
              ...(uid ? ["--user", uid] : []),
              "--volume", `${stateDir}:/data`,
              ...Object.keys(env).flatMap((name) => ["--env", name]),
              IMAGE,
              ...args,
            ],
            { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] },
          )

    // Create and migrate the database, seed it, then serve: no test may run before the seed.
    const migrate = start(["migrate"])
    migrate.stdout.pipe(log, { end: false })
    migrate.stderr.pipe(log, { end: false })
    const migrated = await new Promise((resolve) => migrate.on("exit", resolve))
    if (migrated !== 0) throw new Error(`Migrating the ${instance.name} instance failed (e2e/.output/${instance.log})`)
    const db = new DatabaseSync(path.join(stateDir, "skylearn.db"))
    db.exec("PRAGMA busy_timeout = 5000")
    db.exec(SEED)
    db.close()

    const child = start([])
    if (TARGET === "docker") stops.push(() => spawnSync("docker", ["rm", "--force", container], { stdio: "ignore" }))
    stops.push(() => child.kill())
    child.stdout.pipe(log)
    child.stderr.pipe(log)
    if (instance.name === "main") child.stdout.on("data", (chunk) => process.stdout.write(chunk))
    child.on("exit", (code) => {
      if (code !== null) process.exit(code || 1)
    })
    await waitForHealth(`http://localhost:${instance.port}`, `The ${instance.name} instance`)
  }
}
