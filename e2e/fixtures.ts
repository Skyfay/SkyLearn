import { spawnSync } from "node:child_process"
import { createHash, createHmac, randomBytes } from "node:crypto"
import { existsSync, readFileSync } from "node:fs"
import path from "node:path"
import { DatabaseSync } from "node:sqlite"
import { test as base, expect, type APIRequestContext, type BrowserContext, type CDPSession, type Page } from "@playwright/test"
import { MOCK_MAIL_PORT, OUTPUT_DIR, TARGET } from "./env.mjs"

// Shared helpers for the account tests. Every test gets its own client IP (so per-IP limits of one
// test never hit another), a virtual passkey authenticator and fresh, unique email addresses.

const OUTPUT = path.resolve(import.meta.dirname, "..", OUTPUT_DIR)
const DEV_LOG = path.join(OUTPUT, "dev.log")
/** Any token passes with Cloudflare's Turnstile test secret. */
export const TEST_CAPTCHA = "XXXX.DUMMY.TOKEN.XXXX"

export interface Authenticator {
  cdp: CDPSession
  id: string
  credentialCount: () => Promise<number>
}

export interface Account {
  email: string
  username: string
  password?: string
  recoveryCodes: string[]
}

interface Fixtures {
  ip: string
  /** A second browser (own cookies, own IP, own passkey authenticator), e.g. another device. */
  newDevice: () => Promise<Page>
  authenticator: Authenticator
  uid: () => string
  /** A request to /api/auth outside the browser, from the test's IP unless `ip` is given. */
  api: (
    method: "GET" | "POST",
    endpoint: string,
    body?: unknown,
    options?: { ip?: string; captcha?: boolean },
  ) => Promise<{ status: number; body: Record<string, unknown> }>
}

let counter = 0
/** A unique client IP per test (10.x.y.z), also used by `api` unless another is given. */
export function uniqueIp(seed: string): string {
  const h = createHash("sha256").update(`${seed}-${process.pid}-${counter++}`).digest()
  return `10.${h[0]}.${h[1]}.${(h[2] % 250) + 2}`
}

export const test = base.extend<Fixtures>({
  ip: async ({}, use, testInfo) => {
    await use(uniqueIp(testInfo.testId))
  },
  context: async ({ context, ip, baseURL }, use) => {
    // Only on requests to the app: a custom header on Turnstile's cross-origin requests breaks them.
    await context.route(`${baseURL}/api/**`, (route) =>
      route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
    )
    await use(context)
  },
  // Every page gets a virtual passkey authenticator (Chrome DevTools WebAuthn domain).
  authenticator: [async ({ page }, use) => {
    const cdp = await page.context().newCDPSession(page)
    await cdp.send("WebAuthn.enable")
    const { authenticatorId } = await cdp.send("WebAuthn.addVirtualAuthenticator", {
      options: {
        protocol: "ctap2",
        transport: "internal",
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    })
    await use({
      cdp,
      id: authenticatorId,
      credentialCount: async () => (await cdp.send("WebAuthn.getCredentials", { authenticatorId })).credentials.length,
    })
  }, { auto: true }],
  newDevice: async ({ browser, baseURL }, use, testInfo) => {
    const contexts: BrowserContext[] = []
    await use(async () => {
      const context = await browser.newContext({ baseURL, locale: "en-US" })
      contexts.push(context)
      const ip = uniqueIp(`${testInfo.testId}-device-${contexts.length}`)
      await context.route(`${baseURL}/api/**`, (route) =>
        route.continue({ headers: { ...route.request().headers(), "cf-connecting-ip": ip } }),
      )
      const page = await context.newPage()
      const cdp = await context.newCDPSession(page)
      await cdp.send("WebAuthn.enable")
      await cdp.send("WebAuthn.addVirtualAuthenticator", {
        options: { protocol: "ctap2", transport: "internal", hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
      })
      return page
    })
    await Promise.all(contexts.map((c) => c.close()))
  },
  uid: async ({}, use) => {
    await use(() => randomBytes(5).toString("hex"))
  },
  api: async ({ playwright, baseURL, ip }, use) => {
    const contexts: APIRequestContext[] = []
    await use(async (method, endpoint, body, options = {}) => {
      const request = await playwright.request.newContext({ baseURL })
      contexts.push(request)
      const response = await request.fetch(`/api/auth${endpoint}`, {
        method,
        headers: {
          "cf-connecting-ip": options.ip ?? ip,
          origin: baseURL!,
          ...(options.captcha === false ? {} : { "x-captcha-response": TEST_CAPTCHA }),
        },
        data: body,
      })
      const text = await response.text()
      return { status: response.status(), body: text ? JSON.parse(text) : {} }
    })
    await Promise.all(contexts.map((c) => c.dispose()))
  },
})

export { expect }

/**
 * Runs one SQL statement against the test database (for states the tests cannot reach otherwise):
 * the main instance's, or that of one of the MAIL_INSTANCES.
 */
function sqlOnTestDatabase(sql: string, instance?: string): void {
  const state = path.join(OUTPUT, instance ? `state-${instance}` : "state")
  if (TARGET !== "worker") {
    // The Node server's SQLite file (e2e/server-node.mjs).
    const db = new DatabaseSync(path.join(state, "skylearn.db"))
    try {
      db.exec("PRAGMA busy_timeout = 5000")
      db.exec(sql)
    } finally {
      db.close()
    }
    return
  }
  const run = spawnSync(
    "pnpm",
    ["exec", "wrangler", "d1", "execute", "DB", "--local", "--config", path.join(OUTPUT, "wrangler.jsonc"), "--persist-to", state, "--command", sql],
    { encoding: "utf8" },
  )
  if (run.status !== 0) throw new Error(`wrangler d1 execute failed: ${run.stderr}`)
}

const quoted = (value: string) => `'${value.replaceAll("'", "''")}'`

/**
 * Raises an account's auth epoch directly in the test database, as a recovery or email-code resume
 * does. Stands in for a race the tests cannot time: a session written just after such a change.
 */
export function raiseAuthEpoch(email: string): void {
  sqlOnTestDatabase(`UPDATE "user" SET "auth_epoch" = "auth_epoch" + 1 WHERE "email" = ${quoted(email)}`)
}

/** Makes every session of an account look as if it signed in an hour ago (no longer "fresh"). */
export function ageSessions(email: string): void {
  const hourAgo = new Date(Date.now() - 3_600_000).toISOString()
  sqlOnTestDatabase(`UPDATE "session" SET "created_at" = ${quoted(hourAgo)} WHERE "user_id" IN (SELECT "id" FROM "user" WHERE "email" = ${quoted(email)})`)
}

/**
 * Ends the one-code-per-minute cooldown of an address, so a test need not wait it out. Only the
 * cooldown: the hourly limit of codes keeps counting.
 */
export function endCodeCooldown(email: string, instance?: "smtp" | "resend"): void {
  const subject = createHash("sha256").update(email.trim().toLowerCase()).digest("hex")
  sqlOnTestDatabase(`DELETE FROM "throttle" WHERE "key" = ${quoted(`otp-cooldown:${subject}`)}`, instance)
}

/**
 * Counts `count` answers against an account's daily limit, as if it had stored them in the last
 * hours, so a test need not upload twenty thousand answers.
 */
export function countDailyAnswers(email: string, count: number): void {
  sqlOnTestDatabase(
    `INSERT INTO "throttle" ("key", "count", "window_start") SELECT 'answers:' || "id", ${count}, ${Date.now()} FROM "user" WHERE "email" = ${quoted(email)} ` +
      `ON CONFLICT ("key") DO UPDATE SET "count" = excluded."count", "window_start" = excluded."window_start"`,
  )
}

/**
 * Stores a diamond (a complete time trial at 100 %) for an account, earned at `achievedAt`, as a
 * time trial of every flag would; for the share hint of the public profile.
 */
export function giveDiamond(email: string, achievedAt: Date, exerciseId = "flag-to-name"): void {
  sqlOnTestDatabase(
    `INSERT INTO "personal_best" ("user_id", "pack_id", "exercise_id", "format", "difficulty", "filter_hash", "score_percent", "time_ms", "session_id", "achieved_at") ` +
      `SELECT "id", 'flags-europe', ${quoted(exerciseId)}, 'time-trial', '', '', 100, 90000, 'e2e-diamond', ${quoted(achievedAt.toISOString())} FROM "user" WHERE "email" = ${quoted(email)}`,
  )
}

/**
 * Makes packs look new or grown to an account ("What's new"), as an update with more content
 * would: `forget` drops them from what it has seen, `shrink` lowers the item count it saw.
 */
export function rewindSeenPacks(email: string, change: { forget?: string[]; shrink?: Record<string, number> }): void {
  const user = `(SELECT "id" FROM "user" WHERE "email" = ${quoted(email)})`
  for (const pack of change.forget ?? []) sqlOnTestDatabase(`DELETE FROM "seen_pack" WHERE "user_id" = ${user} AND "pack_id" = ${quoted(pack)}`)
  for (const [pack, by] of Object.entries(change.shrink ?? {})) {
    sqlOnTestDatabase(`UPDATE "seen_pack" SET "item_count" = "item_count" - ${by} WHERE "user_id" = ${user} AND "pack_id" = ${quoted(pack)}`)
  }
}

/** Gives an account the admin role. */
export function makeAdmin(email: string): void {
  sqlOnTestDatabase(`UPDATE "user" SET "role" = 'admin' WHERE "email" = ${quoted(email)}`)
}

// ── Mails ───────────────────────────────────────────────────────────

/** A mail as the SMTP or HTTP API stand-in received it (e2e/server.mjs), decoded. */
export interface ReceivedMail {
  via: "smtp" | "resend"
  to: string
  from: string
  replyTo: string | null
  subject: string
  text: string
  html: string | null
  /** SMTP only: the To and Message-ID headers and the envelope (MAIL FROM, RCPT TO). */
  toHeader?: string
  mailFrom?: string
  rcptTo?: string[]
  messageId?: string
}

/** What the mail stand-ins received for an address (instances with SMTP or an HTTP API). */
export async function receivedMails(email: string): Promise<ReceivedMail[]> {
  const response = await fetch(`http://127.0.0.1:${MOCK_MAIL_PORT}/mailbox/${encodeURIComponent(email)}`)
  return (await response.json()) as ReceivedMail[]
}

/**
 * The texts of all mails to an address so far, whichever instance sent them: the main instance's
 * send_email binding logs the recipient and a text file; the others reach the mail stand-ins.
 * Addresses are unique per test, so the sources never mix.
 */
export async function mailsTo(email: string): Promise<string[]> {
  const log = existsSync(DEV_LOG) ? readFileSync(DEV_LOG, "utf8") : ""
  const logged = [...log.matchAll(/To: (\S+)[\s\S]*?Text: (\S+\.txt)/g)]
    .filter((m) => m[1] === email && existsSync(m[2]))
    .map((m) => readFileSync(m[2], "utf8"))
  return [...logged, ...(await receivedMails(email)).map((mail) => mail.text)]
}

/** Waits for the next mail to an address after `known` earlier ones. */
export async function nextMail(email: string, known = 0): Promise<string> {
  let mail: string | undefined
  await expect
    .poll(async () => {
      mail = (await mailsTo(email))[known]
      return !!mail
    }, { timeout: 15_000, message: `mail to ${email}` })
    .toBe(true)
  return mail!
}

export function codeIn(mail: string): string | null {
  return mail.match(/\b(\d{6})\b/)?.[1] ?? null
}

// ── TOTP (RFC 6238, SHA-1, 30 s, 6 digits) ──────────────────────────

export function totp(base32Secret: string, offsetSteps = 0): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
  let bits = ""
  for (const c of base32Secret.replace(/[\s=]+/g, "").toUpperCase()) bits += alphabet.indexOf(c).toString(2).padStart(5, "0")
  const key = Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + offsetSteps))
  const h = createHmac("sha1", key).update(counter).digest()
  const o = h[h.length - 1] & 15
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0")
}

// ── Flows ───────────────────────────────────────────────────────────

export function newPassword(uid: string): string {
  return `Lern-${uid}-Kiwi-${randomBytes(3).toString("hex")}-Mond`
}

/** Turnstile's test key passes on its own; wait for its token before submitting. */
export async function waitForTurnstile(page: Page): Promise<void> {
  await page.waitForFunction(() => (document.querySelector('input[name="cf-turnstile-response"]') as { value?: string } | null)?.value, null, {
    timeout: 20_000,
  })
}

/** Registration up to the username step: email and the code from the mail. */
export async function registerUntilUsername(page: Page, email: string): Promise<void> {
  await page.goto("/login?tab=register")
  await page.getByLabel("Email").fill(email)
  await waitForTurnstile(page)
  const known = (await mailsTo(email)).length
  await page.getByRole("button", { name: "Send code" }).click()
  await expect(page.getByText("Check your email")).toBeVisible()
  const code = codeIn(await nextMail(email, known))
  expect(code, "registration mail has a code").not.toBeNull()
  await page.getByLabel("6-digit code").fill(code!)
  await page.getByRole("button", { name: "Confirm" }).click()
  await page.waitForURL(/\/welcome/)
}

/** Registration up to the method step: email, code from the mail, username. */
export async function registerUntilMethod(page: Page, email: string, username: string): Promise<void> {
  await registerUntilUsername(page, email)
  await page.getByLabel("Username").fill(username)
  await expect(page.getByText("Available")).toBeVisible()
  await page.getByRole("button", { name: "Continue" }).click()
  await expect(page.getByText("How do you want to sign in?")).toBeVisible()
}

/** Finish setup and return the ten recovery codes. */
export async function finishSetup(page: Page): Promise<string[]> {
  await page.getByRole("button", { name: "Finish setup" }).click()
  await expect(page.getByText("I have saved my recovery codes")).toBeVisible()
  const codes = await page.locator("ol li.select-all").allTextContents()
  await page.getByText("I have saved my recovery codes").click()
  await page.getByRole("button", { name: "Go to SkyLearn" }).click()
  await page.waitForURL(/\/dashboard/)
  return codes.map((c) => c.trim())
}

export async function registerWithPasskey(page: Page, uid: string): Promise<Account> {
  const account = { email: `pk-${uid}@example.com`, username: `pk_${uid}` }
  await registerUntilMethod(page, account.email, account.username)
  await page.getByRole("button", { name: "Create passkey" }).click()
  await expect(page.getByText("Passkey saved.")).toBeVisible()
  return { ...account, recoveryCodes: await finishSetup(page) }
}

export async function registerWithPassword(page: Page, uid: string): Promise<Account> {
  const account = { email: `pw-${uid}@example.com`, username: `pw_${uid}`, password: newPassword(uid) }
  await registerUntilMethod(page, account.email, account.username)
  await page.getByRole("button", { name: "Set password" }).click()
  await page.getByLabel("Password", { exact: true }).fill(account.password)
  await page.getByLabel("Repeat password").fill(account.password)
  await page.getByRole("button", { name: "Set password" }).click()
  await expect(page.getByText("Password saved.")).toBeVisible()
  return { ...account, recoveryCodes: await finishSetup(page) }
}

export async function signOut(page: Page): Promise<void> {
  await page.goto("/settings?section=leave")
  await page.getByRole("button", { name: "Sign out" }).last().click()
  await page.waitForURL(/\/login/)
}

export async function signInWithPassword(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/login")
  await page.getByLabel("Email").fill(email)
  await page.getByLabel("Password").fill(password)
  await waitForTurnstile(page)
  await page.getByRole("button", { name: "Sign in", exact: true }).click()
}

/** Turns on the authenticator app in the settings; returns its secret and backup codes. */
export async function enableTotp(page: Page, password: string): Promise<{ secret: string; backupCodes: string[] }> {
  await page.goto("/settings?section=security")
  await page.getByRole("button", { name: "Set up" }).click()
  await page.getByRole("dialog").getByLabel("Password").fill(password)
  await page.getByRole("dialog").getByRole("button", { name: "Continue" }).click()
  await expect(page.getByRole("img", { name: "QR code for the authenticator app" })).toBeVisible()
  const secret = (await page.locator("p.select-all").first().textContent())!.replace(/\s/g, "")
  await page.getByLabel("6-digit code").fill(totp(secret))
  await page.getByRole("button", { name: "Verify" }).click()
  await expect(page.getByText("The authenticator app is on.")).toBeVisible()
  const backupCodes = (await page.getByRole("list", { name: "Recovery codes" }).locator("li").allTextContents()).map((c) => c.trim())
  return { secret, backupCodes }
}

/** One part of the settings page (a category or a card in it), by its heading. Open its category first (/settings?section=...). */
export function settingsSection(page: Page, title: string) {
  return page.getByRole("region", { name: title, exact: true })
}

export async function signInWithPasskey(page: Page): Promise<void> {
  await page.goto("/login")
  await page.getByRole("button", { name: "Sign in with a passkey" }).click()
  await page.waitForURL(/\/dashboard/)
}
