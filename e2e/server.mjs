// Starts everything the end-to-end tests need, isolated from `pnpm dev`:
//   - a Worker config in e2e/.output/ (from wrangler.jsonc, with test vars) and its own .dev.vars
//   - a fresh local D1 in e2e/.output/state with all migrations applied
//   - a stand-in for OpenID Connect providers: a tiny issuer on MOCK_OIDC_PORT with two clients
//   - a stand-in for a browser push service on MOCK_PUSH_PORT that keeps what it receives
//   - stand-ins for mail services: an SMTP server on MOCK_SMTP_PORT and a Resend-style HTTP API on
//     MOCK_MAIL_PORT, which also lists what both received (GET /mailbox/<address>)
//   - a production build of the app with that config in e2e/.output/dist, served by `vite preview`
//     on APP_PORT (workerd, as `vite dev` but without compiling every module on request, which
//     made the tests several times slower in CI); its output is also written to
//     e2e/.output/dev.log (the tests read the registration codes from the mails logged there)
//   - more instances of that build with other mail providers (MAIL_INSTANCES: SMTP, an HTTP API,
//     none, which also turns guest mode off), each with its own D1, served by `wrangler dev` on their own ports
// With SKYLEARN_E2E_TARGET "node" or "docker" (e2e/env.mjs) the same instances run on the Node
// server of the Docker image instead (e2e/server-node.mjs), as processes or containers, each with
// its own SQLite file in e2e/.output/state*/; the main instance then mails through the SMTP stand-in.
// Playwright starts this file as its webServer (playwright.config.ts).

import { spawn, spawnSync } from "node:child_process"
import { createHash, generateKeyPairSync, randomBytes, sign, webcrypto } from "node:crypto"
import { cpSync, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { createServer } from "node:http"
import { createServer as createTcpServer } from "node:net"
import path from "node:path"
import ts from "typescript"
import {
  APP_PORT,
  MAIL_INSTANCES,
  MOCK_MAIL_API_KEY,
  MOCK_MAIL_PORT,
  MOCK_OIDC_PORT,
  MOCK_PUSH_PORT,
  MOCK_SMTP_PORT,
  OIDC_CLIENTS,
  OUTPUT_DIR,
  TARGET,
} from "./env.mjs"

const root = path.resolve(import.meta.dirname, "..")
const out = path.resolve(root, OUTPUT_DIR)
const appUrl = `http://localhost:${APP_PORT}`
const issuer = `http://localhost:${MOCK_OIDC_PORT}`

rmSync(out, { recursive: true, force: true })
mkdirSync(out, { recursive: true })

// ── Worker config and secrets ───────────────────────────────────────

const source = ts.parseConfigFileTextToJson("wrangler.jsonc", readFileSync(path.join(root, "wrangler.jsonc"), "utf8"))
if (source.error) throw new Error("Cannot parse wrangler.jsonc")
const config = source.config
delete config.$schema
delete config.env
delete config.routes
config.main = path.join(root, config.main)
for (const db of config.d1_databases) db.migrations_dir = path.join(root, db.migrations_dir)
config.vars = {
  ...config.vars,
  APP_URL: appUrl,
  // Cloudflare's Turnstile test key: the widget always passes.
  TURNSTILE_ENABLED: "true",
  TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
  OIDC_PROVIDERS: OIDC_CLIENTS.map(({ id, name, clientId }) => ({ id, name, issuer, clientId })),
  ADMIN_USER_IDS: "",
}
// A VAPID pair for Web Push, like `pnpm vapid:generate`.
const vapid = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])
const vapidPublic = Buffer.from(await webcrypto.subtle.exportKey("raw", vapid.publicKey)).toString("base64url")
const { d: vapidPrivate } = await webcrypto.subtle.exportKey("jwk", vapid.privateKey)
config.vars.VAPID_PUBLIC_KEY = vapidPublic
const configPath = path.join(out, "wrangler.jsonc")
writeFileSync(configPath, JSON.stringify(config, null, 2))
const secrets = [
  `BETTER_AUTH_SECRET=${randomBytes(32).toString("base64url")}`,
  "TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA",
  ...OIDC_CLIENTS.map(({ id, clientSecret }) => `OIDC_CLIENT_SECRET_${id.toUpperCase().replaceAll("-", "_")}=${clientSecret}`),
  `VAPID_PRIVATE_KEY=${vapidPrivate}`,
]
writeFileSync(path.join(out, ".dev.vars"), [...secrets, ""].join("\n"))

// ── Fresh local D1 ──────────────────────────────────────────────────

/** Applies every migration to a new local D1 in `stateDir` and adds the placeholder admin. */
function prepareDatabase(stateDir) {
  const migrate = spawnSync(
    "pnpm",
    ["exec", "wrangler", "d1", "migrations", "apply", "DB", "--local", "--config", configPath, "--persist-to", stateDir],
    { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1" } },
  )
  if (migrate.status !== 0) {
    process.stderr.write(migrate.stdout)
    process.stderr.write(migrate.stderr)
    throw new Error("Applying the migrations to the e2e database failed")
  }

  // The first account of an instance becomes admin. A finished placeholder admin takes that place,
  // so every test account starts as an ordinary user.
  const seed = spawnSync(
    "pnpm",
    [
      "exec", "wrangler", "d1", "execute", "DB", "--local", "--config", configPath, "--persist-to", stateDir, "--command",
      `INSERT INTO "user" ("id", "name", "email", "email_verified", "onboarding_completed", "role", "created_at", "updated_at") VALUES ('e2e-first-user', '', 'first-user@e2e.invalid', true, true, 'admin', '2026-01-01T00:00:00.000Z', '2026-01-01T00:00:00.000Z')`,
    ],
    { cwd: root, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, CI: "1" } },
  )
  if (seed.status !== 0) {
    process.stderr.write(seed.stderr)
    throw new Error("Seeding the e2e database failed")
  }
}

const state = path.join(out, "state")
if (TARGET === "worker") prepareDatabase(state)

// ── OpenID Connect stand-in (authorization code + PKCE) ─────────────

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 })
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "e2e", alg: "RS256", use: "sig" }
/** code -> what the sign-in page submitted and what the authorize request asked for */
const codes = new Map()
/** access token -> claims */
const tokens = new Map()

const b64url = (value) => Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url")
function idToken(claims) {
  const head = b64url({ alg: "RS256", typ: "JWT", kid: "e2e" })
  const body = b64url(claims)
  return `${head}.${body}.${sign("sha256", Buffer.from(`${head}.${body}`), privateKey).toString("base64url")}`
}
const escape = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)
function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" })
  res.end(JSON.stringify(body))
}
async function readBody(req) {
  let data = ""
  for await (const chunk of req) data += chunk
  return new URLSearchParams(data)
}

createServer(async (req, res) => {
  const url = new URL(req.url, issuer)
  if (url.pathname === "/.well-known/openid-configuration") {
    return json(res, 200, {
      issuer,
      authorization_endpoint: `${issuer}/authorize`,
      token_endpoint: `${issuer}/token`,
      userinfo_endpoint: `${issuer}/userinfo`,
      jwks_uri: `${issuer}/jwks`,
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["RS256"],
      code_challenge_methods_supported: ["S256"],
      scopes_supported: ["openid", "email", "profile"],
      token_endpoint_auth_methods_supported: ["client_secret_basic", "client_secret_post"],
    })
  }
  if (url.pathname === "/jwks") return json(res, 200, { keys: [jwk] })
  // The sign-in form posts back here; the code goes back to SkyLearn's callback.
  if (req.method === "POST" && url.pathname === "/authorize") {
    const form = await readBody(req)
    const code = randomBytes(16).toString("base64url")
    codes.set(code, {
      sub: form.get("sub"),
      email: form.get("email"),
      emailVerified: form.get("email_verified") === "on",
      nonce: form.get("nonce"),
      challenge: form.get("code_challenge"),
      redirectUri: form.get("redirect_uri"),
      clientId: form.get("client_id"),
    })
    const back = new URL(form.get("redirect_uri"))
    back.searchParams.set("code", code)
    back.searchParams.set("state", form.get("state") ?? "")
    back.searchParams.set("iss", issuer)
    res.writeHead(302, { location: back.toString() })
    res.end()
    return
  }

  // The sign-in page: the test types the provider's user id (sub) and email it wants to be.
  if (url.pathname === "/authorize") {
    const q = url.searchParams
    const client = OIDC_CLIENTS.find((c) => c.clientId === q.get("client_id"))
    if (!client || q.get("code_challenge_method") !== "S256" || !q.get("code_challenge")) {
      return json(res, 400, { error: "invalid_request" })
    }
    const hidden = [...q].map(([k, v]) => `<input type="hidden" name="${escape(k)}" value="${escape(v)}">`).join("")
    res.writeHead(200, { "content-type": "text/html; charset=utf-8" })
    return res.end(`<!doctype html><title>${escape(client.name)} (test)</title><h1>${escape(client.name)} (test)</h1>
<form method="post" action="/authorize">${hidden}
<label>User id <input name="sub"></label>
<label>Email <input name="email"></label>
<label><input type="checkbox" name="email_verified" checked> Email verified</label>
<button>Sign in</button></form>`)
  }
  if (req.method === "POST" && url.pathname === "/token") {
    const form = await readBody(req)
    const entry = codes.get(form.get("code"))
    codes.delete(form.get("code"))
    const basic = (req.headers.authorization ?? "").replace(/^Basic /, "")
    const [id, secret] = basic ? Buffer.from(basic, "base64").toString().split(":").map(decodeURIComponent) : [form.get("client_id"), form.get("client_secret")]
    const verifier = form.get("code_verifier") ?? ""
    const client = OIDC_CLIENTS.find((c) => c.clientId === id)
    if (!entry || !client || secret !== client.clientSecret || entry.clientId !== id) return json(res, 400, { error: "invalid_grant" })
    if (createHash("sha256").update(verifier).digest("base64url") !== entry.challenge) return json(res, 400, { error: "invalid_grant" })
    if (form.get("redirect_uri") !== entry.redirectUri) return json(res, 400, { error: "invalid_grant" })
    const now = Math.floor(Date.now() / 1000)
    const claims = { sub: entry.sub, email: entry.email, email_verified: entry.emailVerified }
    const accessToken = randomBytes(24).toString("base64url")
    tokens.set(accessToken, claims)
    return json(res, 200, {
      access_token: accessToken,
      token_type: "Bearer",
      expires_in: 3600,
      scope: "openid email profile",
      id_token: idToken({ iss: issuer, aud: client.clientId, iat: now, exp: now + 600, ...(entry.nonce ? { nonce: entry.nonce } : {}), ...claims }),
    })
  }
  if (url.pathname === "/userinfo") {
    const claims = tokens.get((req.headers.authorization ?? "").replace(/^Bearer /, ""))
    return claims ? json(res, 200, claims) : json(res, 401, { error: "invalid_token" })
  }
  json(res, 404, { error: "not_found" })
})
  .listen(MOCK_OIDC_PORT, "127.0.0.1")

// ── Push service stand-in ───────────────────────────────────────────
// POST /push/<id> stores the message (headers and encrypted body, base64); GET /received/<id>
// returns what arrived for that subscription. /push/gone/<id> answers 410 like a dropped one.

const pushed = new Map()
createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${MOCK_PUSH_PORT}`)
  if (req.method === "POST" && url.pathname.startsWith("/push/")) {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    if (url.pathname.startsWith("/push/gone/")) {
      res.writeHead(410)
      return res.end()
    }
    const id = url.pathname.slice("/push/".length)
    const list = pushed.get(id) ?? []
    list.push({ headers: req.headers, body: Buffer.concat(chunks).toString("base64") })
    pushed.set(id, list)
    res.writeHead(201)
    return res.end()
  }
  if (url.pathname.startsWith("/received/")) return json(res, 200, pushed.get(url.pathname.slice("/received/".length)) ?? [])
  json(res, 404, { error: "not_found" })
}).listen(MOCK_PUSH_PORT, "127.0.0.1")

// ── Mail stand-ins ──────────────────────────────────────────────────
// Every mail that reaches the SMTP server or the HTTP API is kept, decoded, per recipient:
// { via, to, from, replyTo, subject, text, html } and for SMTP also { toHeader, messageId, mailFrom, rcptTo }.

const mailbox = new Map()
function deliver(mail) {
  const list = mailbox.get(mail.to) ?? []
  list.push(mail)
  mailbox.set(mail.to, list)
}

/** RFC 2047 encoded words (=?UTF-8?B?...?=) back to text. */
function decodeWords(value) {
  return value
    .replace(/\?=\s+=\?/g, "?==?")
    .replace(/=\?UTF-8\?B\?([^?]*)\?=/gi, (_, b64) => Buffer.from(b64, "base64").toString("utf8"))
}

/** Headers (lower-case names, unfolded, decoded) and body of one MIME entity. */
function parseEntity(raw) {
  const split = raw.indexOf("\r\n\r\n")
  const head = split < 0 ? raw : raw.slice(0, split)
  const body = split < 0 ? "" : raw.slice(split + 4)
  const headers = {}
  for (const line of head.replace(/\r\n[ \t]/g, " ").split("\r\n")) {
    const colon = line.indexOf(":")
    if (colon > 0) headers[line.slice(0, colon).trim().toLowerCase()] = decodeWords(line.slice(colon + 1).trim())
  }
  return { headers, body }
}

function decodeBody(entity) {
  return (entity.headers["content-transfer-encoding"] ?? "").toLowerCase() === "base64"
    ? Buffer.from(entity.body.replace(/\s+/g, ""), "base64").toString("utf8")
    : entity.body
}

/** The parts of an SMTP message as the tests want them. */
function parseMessage(raw) {
  const message = parseEntity(raw)
  const type = message.headers["content-type"] ?? "text/plain"
  const parts = {}
  const boundary = /boundary="?([^";]+)"?/i.exec(type)?.[1]
  if (boundary) {
    for (const chunk of message.body.split(`--${boundary}`).slice(1)) {
      if (chunk.startsWith("--")) break
      const part = parseEntity(chunk.replace(/^\r\n/, ""))
      parts[(part.headers["content-type"] ?? "").split(";")[0].trim()] = decodeBody(part)
    }
  } else {
    parts[type.split(";")[0].trim()] = decodeBody(message)
  }
  return {
    from: message.headers.from,
    to: message.headers.to,
    replyTo: message.headers["reply-to"] ?? null,
    subject: message.headers.subject,
    messageId: message.headers["message-id"],
    text: parts["text/plain"] ?? "",
    html: parts["text/html"] ?? null,
  }
}

// SMTP without TLS or sign-in (the instance uses SMTP_SECURITY none): enough of RFC 5321 for one
// mail per connection, as the app sends them.
createTcpServer((socket) => {
  socket.setEncoding("utf8")
  let buffer = ""
  let data = null
  let mailFrom = null
  let rcptTo = []
  const reply = (line) => socket.write(`${line}\r\n`)
  reply("220 mock-smtp ESMTP ready")
  socket.on("data", (chunk) => {
    buffer += chunk
    let end
    while ((end = buffer.indexOf("\r\n")) >= 0) {
      const line = buffer.slice(0, end)
      buffer = buffer.slice(end + 2)
      if (data !== null) {
        if (line === ".") {
          const parsed = parseMessage(data)
          for (const to of rcptTo) deliver({ via: "smtp", ...parsed, toHeader: parsed.to, to, mailFrom, rcptTo })
          data = null
          reply("250 2.0.0 queued")
        } else data += `${line.startsWith(".") ? line.slice(1) : line}\r\n`
        continue
      }
      const verb = line.split(" ")[0].toUpperCase()
      if (verb === "EHLO") reply("250-mock-smtp\r\n250 8BITMIME")
      else if (verb === "MAIL") {
        mailFrom = /<([^>]*)>/.exec(line)?.[1] ?? null
        rcptTo = []
        reply("250 2.1.0 ok")
      } else if (verb === "RCPT") {
        rcptTo.push(/<([^>]*)>/.exec(line)?.[1] ?? "")
        reply("250 2.1.5 ok")
      } else if (verb === "DATA") {
        data = ""
        reply("354 end with <CRLF>.<CRLF>")
      } else if (verb === "RSET") reply("250 2.0.0 ok")
      else if (verb === "QUIT") {
        reply("221 2.0.0 bye")
        socket.end()
      } else reply("502 5.5.2 not implemented")
    }
  })
  socket.on("error", () => undefined)
}).listen(MOCK_SMTP_PORT, "127.0.0.1")

// POST /emails like Resend's API (Bearer MOCK_MAIL_API_KEY); GET /mailbox/<address> lists what the
// SMTP server and the API received for an address.
createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${MOCK_MAIL_PORT}`)
  if (req.method === "POST" && url.pathname === "/emails") {
    let raw = ""
    for await (const chunk of req) raw += chunk
    if (req.headers.authorization !== `Bearer ${MOCK_MAIL_API_KEY}`) return json(res, 401, { message: "API key is invalid" })
    const body = JSON.parse(raw)
    for (const to of body.to ?? []) {
      deliver({
        via: "resend",
        to,
        from: body.from,
        replyTo: body.reply_to ?? null,
        subject: body.subject,
        text: body.text ?? "",
        html: body.html ?? null,
        contentType: req.headers["content-type"],
      })
    }
    return json(res, 200, { id: randomBytes(8).toString("hex") })
  }
  if (req.method === "GET" && url.pathname.startsWith("/mailbox/")) {
    return json(res, 200, mailbox.get(decodeURIComponent(url.pathname.slice("/mailbox/".length))) ?? [])
  }
  json(res, 404, { error: "not_found" })
}).listen(MOCK_MAIL_PORT, "127.0.0.1")

if (TARGET !== "worker") {
  const { startNodeInstances } = await import("./server-node.mjs")
  await startNodeInstances({ root, out, vars: config.vars, secrets })
} else {
  // ── The app ─────────────────────────────────────────────────────────

  const env = {
    ...process.env,
    SKYLEARN_WRANGLER_CONFIG: configPath,
    SKYLEARN_STATE_DIR: state,
    SKYLEARN_E2E_OUT_DIR: path.relative(root, path.join(out, "dist")),
  }

  // The build points .wrangler/deploy/config.json (what `wrangler deploy` and `vite preview` read) at
  // its output. Preview needs that while it starts; afterwards the previous file comes back, so a
  // later deploy from this checkout never picks up the test build.
  const deployConfig = path.join(root, ".wrangler", "deploy", "config.json")
  const previousDeployConfig = existsSync(deployConfig) ? readFileSync(deployConfig) : null
  let restored = false
  function restoreDeployConfig() {
    if (restored) return
    restored = true
    if (previousDeployConfig) writeFileSync(deployConfig, previousDeployConfig)
    else rmSync(deployConfig, { force: true })
  }
  process.on("exit", restoreDeployConfig)

  const build = spawnSync("pnpm", ["exec", "vite", "build", "--logLevel", "warn"], { cwd: root, env, stdio: ["ignore", "pipe", "pipe"] })
  if (build.status !== 0) {
    restoreDeployConfig()
    process.stderr.write(build.stdout)
    process.stderr.write(build.stderr)
    throw new Error("Building the app for the e2e tests failed")
  }

  // ── More instances with other mail providers ────────────────────────
  // Copies of the build next to it (so its assets in dist/client still resolve), each with its own
  // vars, secrets and D1, served by `wrangler dev` without building again.

  const children = []
  process.on("exit", () => children.forEach((child) => child.kill()))
  const builtWorker = path.join(out, "dist", "skylearn")
  const mailVars = {
    smtp: { MAIL_PROVIDER: "smtp", SMTP_HOST: "localhost", SMTP_PORT: String(MOCK_SMTP_PORT), SMTP_SECURITY: "none" },
    resend: { MAIL_PROVIDER: "resend", MAIL_API_URL: `http://localhost:${MOCK_MAIL_PORT}/emails` },
    // The instance for a closed group: no mail, and no learning without an account.
    none: { MAIL_PROVIDER: "none", GUEST_MODE: "false" },
  }
  const mailSecrets = { resend: [`MAIL_API_KEY=${MOCK_MAIL_API_KEY}`] }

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

  await Promise.all(
    Object.entries(MAIL_INSTANCES).map(async ([name, { port }]) => {
      const dir = path.join(out, "dist", `skylearn-${name}`)
      cpSync(builtWorker, dir, { recursive: true })
      const workerConfig = JSON.parse(readFileSync(path.join(dir, "wrangler.json"), "utf8"))
      delete workerConfig.configPath
      delete workerConfig.userConfigPath
      workerConfig.vars = { ...workerConfig.vars, APP_URL: `http://localhost:${port}`, ...mailVars[name] }
      writeFileSync(path.join(dir, "wrangler.json"), JSON.stringify(workerConfig, null, 2))
      writeFileSync(path.join(dir, ".dev.vars"), [...secrets, ...(mailSecrets[name] ?? []), ""].join("\n"))
      const stateDir = path.join(out, `state-${name}`)
      prepareDatabase(stateDir)
      const instanceLog = createWriteStream(path.join(out, `${name}.log`))
      const child = spawn(
        "pnpm",
        ["exec", "wrangler", "dev", "--config", path.join(dir, "wrangler.json"), "--port", String(port), "--ip", "localhost", "--persist-to", stateDir, "--show-interactive-dev-session=false"],
        { cwd: root, env: { ...process.env, CI: "1" }, stdio: ["ignore", "pipe", "pipe"] },
      )
      children.push(child)
      child.stdout.pipe(instanceLog)
      child.stderr.pipe(instanceLog)
      child.on("exit", (code) => {
        if (code !== null) process.exit(code || 1)
      })
      await waitForHealth(`http://localhost:${port}`, `The ${name} instance`)
    }),
  )

  const log = createWriteStream(path.join(out, "dev.log"))
  const preview = spawn("pnpm", ["exec", "vite", "preview", "--port", String(APP_PORT), "--strictPort"], {
    cwd: root,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  })
  for (const stream of [preview.stdout, preview.stderr]) {
    stream.on("data", (chunk) => {
      log.write(chunk)
      process.stdout.write(chunk)
    })
  }
  preview.on("exit", (code) => process.exit(code ?? 1))
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      preview.kill(signal)
      children.forEach((child) => child.kill(signal))
    })
  }

  for (let i = 0; i < 600 && !restored; i++) {
    try {
      if ((await fetch(`${appUrl}/api/health`)).ok) restoreDeployConfig()
    } catch {
      // not listening yet
    }
    if (!restored) await new Promise((resolve) => setTimeout(resolve, 200))
  }
}
