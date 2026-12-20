import { spawnSync } from "node:child_process"
import { randomBytes } from "node:crypto"
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { previewConfig, previewNames, type PreviewTarget } from "./config.ts"

// Pull request previews (.github/workflows/preview.yml, docs/developer-guide/previews.md).
//
//   node scripts/preview/cli.ts deploy   after CLOUDFLARE_ENV=dev pnpm build: create the preview's D1
//                                        (jurisdiction eu) if needed, apply the migrations, deploy
//   node scripts/preview/cli.ts remove   delete the preview's Worker, its address and its D1
//
// Environment: PR_NUMBER, CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, optionally PREVIEW_DOMAIN
// (empty: the account's workers.dev subdomain). The deploy writes the preview's address to
// $GITHUB_OUTPUT as `url`.

const API = "https://api.cloudflare.com/client/v4"
const root = path.resolve(import.meta.dirname, "../..")
const builtConfigPath = path.join(root, "dist/skylearn/wrangler.json")

function required(name: string): string {
  const value = process.env[name]?.trim()
  if (!value) throw new Error(`${name} is not set`)
  return value
}

const account = required("CLOUDFLARE_ACCOUNT_ID")
const token = required("CLOUDFLARE_API_TOKEN")
const target: PreviewTarget = { number: Number(required("PR_NUMBER")), domain: process.env.PREVIEW_DOMAIN?.trim().toLowerCase() || null }
const names = previewNames(target)

interface ApiResponse<T> {
  success: boolean
  result: T
  errors?: { code: number; message: string }[]
}

async function api<T>(method: string, pathname: string, body?: unknown): Promise<{ status: number; data: ApiResponse<T> }> {
  const response = await fetch(`${API}${pathname}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = (await response.json().catch(() => ({ success: false, result: null }))) as ApiResponse<T>
  return { status: response.status, data }
}

async function apiOk<T>(method: string, pathname: string, body?: unknown): Promise<T> {
  const { status, data } = await api<T>(method, pathname, body)
  if (!data.success) throw new Error(`${method} ${pathname}: ${status} ${JSON.stringify(data.errors ?? [])}`)
  return data.result
}

function wrangler(args: string[], extraEnv: Record<string, string> = {}) {
  const run = spawnSync("pnpm", ["exec", "wrangler", ...args], { cwd: root, stdio: "inherit", env: { ...process.env, ...extraEnv } })
  if (run.status !== 0) throw new Error(`wrangler ${args.join(" ")} failed`)
}

async function findDatabase(): Promise<string | null> {
  const list = await apiOk<{ uuid: string; name: string }[]>("GET", `/accounts/${account}/d1/database?name=${encodeURIComponent(names.database)}&per_page=100`)
  return list.find((db) => db.name === names.database)?.uuid ?? null
}

/** The preview's address: its custom domain, or <worker>.<account subdomain>.workers.dev. */
async function previewOrigin(): Promise<string> {
  if (names.customDomain) return `https://${names.customDomain}`
  const { subdomain } = await apiOk<{ subdomain: string }>("GET", `/accounts/${account}/workers/subdomain`)
  return `https://${names.worker}.${subdomain}.workers.dev`
}

async function deploy() {
  let databaseId = await findDatabase()
  if (!databaseId) {
    console.log(`Creating D1 ${names.database} (jurisdiction eu)`)
    databaseId = (await apiOk<{ uuid: string }>("POST", `/accounts/${account}/d1/database`, { name: names.database, jurisdiction: "eu" })).uuid
  }
  const origin = await previewOrigin()

  // wrangler deploy and wrangler d1 read this file (.wrangler/deploy/config.json points to it).
  const built = JSON.parse(readFileSync(builtConfigPath, "utf8")) as Record<string, unknown>
  writeFileSync(builtConfigPath, JSON.stringify(previewConfig(built, target, databaseId, origin), null, 2))

  wrangler(["d1", "migrations", "apply", "DB", "--remote"], { CI: "true" })

  // The auth secret is set once per preview: a new one on every push would sign everyone out.
  const secrets = await api<{ name: string }[]>("GET", `/accounts/${account}/workers/scripts/${names.worker}/secrets`)
  const hasSecret = secrets.data.success && secrets.data.result.some((secret) => secret.name === "BETTER_AUTH_SECRET")
  const dir = mkdtempSync(path.join(tmpdir(), "preview-"))
  try {
    const args = ["deploy"]
    if (!hasSecret) {
      const file = path.join(dir, "secrets.json")
      writeFileSync(file, JSON.stringify({ BETTER_AUTH_SECRET: randomBytes(32).toString("base64url") }), { mode: 0o600 })
      args.push("--secrets-file", file)
    }
    wrangler(args)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }

  console.log(`Preview: ${origin}`)
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `url=${origin}\n`)
}

async function remove() {
  // The custom domain first, and the certificate Cloudflare issued for it (deleting the domain
  // keeps the certificate).
  if (names.customDomain) {
    const domains = await apiOk<{ id: string; hostname: string; zone_id: string }[]>("GET", `/accounts/${account}/workers/domains?service=${names.worker}`)
    for (const domain of domains) {
      await apiOk("DELETE", `/accounts/${account}/workers/domains/${domain.id}`)
      console.log(`Removed the address ${domain.hostname}`)
      const packs = await api<{ id: string; hosts: string[] }[]>("GET", `/zones/${domain.zone_id}/ssl/certificate_packs?status=all&per_page=100`)
      if (!packs.data.success) {
        console.warn(`Could not list the certificates of the zone (token needs SSL and Certificates: Edit): ${JSON.stringify(packs.data.errors)}`)
        continue
      }
      for (const pack of packs.data.result.filter((candidate) => candidate.hosts.length === 1 && candidate.hosts[0] === domain.hostname)) {
        const deleted = await api("DELETE", `/zones/${domain.zone_id}/ssl/certificate_packs/${pack.id}`)
        if (deleted.data.success) console.log(`Removed the certificate of ${domain.hostname}`)
        else console.warn(`Could not remove the certificate ${pack.id}: ${JSON.stringify(deleted.data.errors)}`)
      }
    }
  }

  const script = await api("DELETE", `/accounts/${account}/workers/scripts/${names.worker}?force=true`)
  if (script.data.success) console.log(`Removed the Worker ${names.worker}`)
  else if (script.status !== 404) throw new Error(`Could not remove the Worker: ${JSON.stringify(script.data.errors)}`)

  const databaseId = await findDatabase()
  if (databaseId) {
    await apiOk("DELETE", `/accounts/${account}/d1/database/${databaseId}`)
    console.log(`Removed the D1 ${names.database}`)
  }
}

const command = process.argv[2]
if (command === "deploy") await deploy()
else if (command === "remove") await remove()
else {
  console.error("usage: node scripts/preview/cli.ts deploy|remove")
  process.exit(2)
}
