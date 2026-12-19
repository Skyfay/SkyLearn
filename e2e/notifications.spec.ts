import { createDecipheriv, createECDH, hkdfSync, randomBytes, randomUUID } from "node:crypto"
import { request as httpRequest } from "node:http"
import type { APIRequestContext, Page } from "@playwright/test"
import { MOCK_PUSH_PORT } from "./env.mjs"
import { expect, raiseAuthEpoch, registerWithPasskey, settingsSection, signInWithPasskey, test } from "./fixtures"

// The notification service: the in-app inbox behind the bell, the settings, Web Push to a
// stand-in push service (VAPID and the encrypted payload checked here), the daily reminder run by
// the cron and the notice for a better gem.

const PUSH = `http://127.0.0.1:${MOCK_PUSH_PORT}`
const DAY = 86_400_000

/** A browser's side of a push subscription: its keys, so the test can decrypt what arrives. */
function subscriber() {
  const ecdh = createECDH("prime256v1")
  ecdh.generateKeys()
  const auth = randomBytes(16)
  const id = randomUUID()
  return {
    id,
    endpoint: `${PUSH}/push/${id}`,
    keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: auth.toString("base64url") },
    /** RFC 8291: aes128gcm content encoding with the subscriber's ECDH key and auth secret. */
    decrypt(body: Buffer): Record<string, unknown> {
      const salt = body.subarray(0, 16)
      const idLength = body[20]
      const serverKey = body.subarray(21, 21 + idLength)
      const ciphertext = body.subarray(21 + idLength)
      const secret = ecdh.computeSecret(serverKey)
      const info = Buffer.concat([Buffer.from("WebPush: info\0"), ecdh.getPublicKey(), serverKey])
      const ikm = Buffer.from(hkdfSync("sha256", secret, auth, info, 32))
      const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16))
      const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12))
      const decipher = createDecipheriv("aes-128-gcm", cek, nonce)
      decipher.setAuthTag(ciphertext.subarray(ciphertext.length - 16))
      const padded = Buffer.concat([decipher.update(ciphertext.subarray(0, ciphertext.length - 16)), decipher.final()])
      const end = padded.lastIndexOf(2)
      return JSON.parse(padded.subarray(0, end).toString("utf8")) as Record<string, unknown>
    },
  }
}

interface Received {
  headers: Record<string, string>
  body: string
}

async function received(request: APIRequestContext, id: string): Promise<Received[]> {
  return (await (await request.get(`${PUSH}/received/${id}`)).json()) as Received[]
}

function post(page: Page, ip: string, path: string, data: unknown) {
  return page.request.post(path, { data, headers: { "cf-connecting-ip": ip, "content-type": "application/json" } })
}

async function inbox(page: Page, ip: string): Promise<{ items: { type: string; data: Record<string, unknown> }[]; unread: number }> {
  return (await page.request.get("/api/notifications", { headers: { "cf-connecting-ip": ip } })).json()
}

/** Runs the Worker's cron handler as if it fired at `time`. */
async function runCron(page: Page, time: number) {
  const response = await page.request.get(`/cdn-cgi/local/scheduled?cron=${encodeURIComponent("*/15 * * * *")}&time=${time}`)
  expect(response.ok()).toBe(true)
  expect(await response.text()).toBe("ok")
}

/** A short learn session of "Flags of Europe" answered at `now`: three cards. */
function learnSession(now = Date.now(), keys = ["ch", "de", "at"]) {
  return {
    id: randomUUID(),
    packId: "flags-europe",
    mode: "learn",
    startedAt: now - 10_000,
    finishedAt: now,
    locale: "en",
    contentVersion: 1,
    utcOffset: 0,
    answers: keys.map((key, i) => ({
      itemKey: key,
      exerciseId: "flag-to-name",
      module: "multiple-choice",
      correct: true,
      rating: 3,
      givenKey: key,
      durationMs: 1_000,
      answeredAt: now - 9_000 + i * 1_000,
    })),
  }
}

test("a test notice reaches the inbox and an encrypted push with VAPID", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/dashboard")
  await expect(page.getByTestId("notification-bell")).toBeVisible()
  await expect(page.getByTestId("notification-count")).toHaveCount(0)

  const browser = subscriber()
  expect((await post(page, ip, "/api/notifications/push/subscribe", { endpoint: browser.endpoint, keys: browser.keys })).status()).toBe(200)

  await page.goto("/settings?section=notifications")
  const section = settingsSection(page, "Notifications")
  await section.getByTestId("notification-test").click()
  await expect(section.getByText("Test sent. It should appear in a moment.")).toBeVisible()

  // In the app: the bell counts it, opening the inbox shows it and marks it read.
  await expect(page.getByTestId("notification-count")).toHaveText("1")
  await page.getByTestId("notification-bell").click()
  await expect(page.getByTestId("notification-item")).toContainText("Notifications work on this device.")
  await expect(page.getByTestId("notification-count")).toHaveCount(0)
  expect((await inbox(page, ip)).unread).toBe(0)

  // On the push service: one message, signed with VAPID, aes128gcm, readable only with the browser's keys.
  const messages = await received(page.request, browser.id)
  expect(messages).toHaveLength(1)
  expect(messages[0].headers["content-encoding"]).toBe("aes128gcm")
  expect(messages[0].headers.authorization).toMatch(/^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=[\w-]+$/)
  expect(Number(messages[0].headers.ttl)).toBeGreaterThan(0)
  expect(browser.decrypt(Buffer.from(messages[0].body, "base64"))).toEqual({
    title: "SkyLearn test",
    body: "Notifications work on this device.",
    url: "/settings?section=notifications",
    tag: "test",
  })
})

test("notices can be deleted one by one or all at once", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/dashboard")
  for (let i = 0; i < 3; i++) expect((await post(page, ip, "/api/notifications/test", {})).status()).toBe(200)
  await page.reload()
  await expect(page.getByTestId("notification-count")).toHaveText("3")

  // The × deletes one notice and leaves the menu open.
  await page.getByTestId("notification-bell").click()
  await expect(page.getByTestId("notification-item")).toHaveCount(3)
  await page.getByTestId("notification-delete").first().click()
  await expect(page.getByTestId("notification-item")).toHaveCount(2)
  await expect.poll(async () => (await inbox(page, ip)).items.length).toBe(2)

  // The Delete key removes the focused one.
  await page.getByTestId("notification-item").first().focus()
  await page.keyboard.press("Delete")
  await expect(page.getByTestId("notification-item")).toHaveCount(1)

  // "Clear all" empties the inbox.
  await page.getByTestId("notifications-clear").click()
  await expect(page.getByTestId("notification-inbox")).toContainText("Nothing new.")
  await expect.poll(async () => (await inbox(page, ip)).items.length).toBe(0)
})

test("notification settings are kept, and only push services are accepted", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  await page.goto("/settings?section=notifications")
  const section = settingsSection(page, "Notifications")
  await section.getByLabel("Daily reminder").selectOption({ label: "07:30" })
  await expect(section.getByText("Saved.")).toBeVisible()
  await section.getByTestId("pref-award-push").click()
  await section.getByTestId("quiet-toggle").click()
  await expect(section.getByLabel("From")).toHaveCount(0)

  await page.reload()
  await expect(section.getByLabel("Daily reminder")).toHaveValue(String(7 * 60 + 30))
  await expect(section.getByTestId("pref-award-push")).toHaveAttribute("data-checked", "")
  await expect(section.getByTestId("quiet-toggle")).not.toHaveAttribute("data-checked", "")
  const settings = await (await page.request.get("/api/notifications/settings", { headers: { "cf-connecting-ip": ip } })).json()
  expect(settings.settings).toMatchObject({ reminderMinute: 450, quietStart: null, quietEnd: null, preferences: { award: { in_app: true, push: true } } })
  expect(settings.push.available).toBe(true)

  const keys = subscriber().keys
  expect((await post(page, ip, "/api/notifications/push/subscribe", { endpoint: "https://evil.example/push", keys })).status()).toBe(422)
  expect((await post(page, ip, "/api/notifications/settings", { ...settings.settings, timezone: "Mars/Olympus" })).status()).toBe(400)
  expect((await post(page, ip, "/api/notifications/settings", { ...settings.settings, reminderMinute: 7 })).status()).toBe(400)
})

test("the daily reminder tells about due cards once a day, quietly in quiet hours", async ({ page, ip, uid }) => {
  const account = await registerWithPasskey(page, uid())
  expect((await post(page, ip, "/api/sessions", learnSession())).status()).toBe(200)
  const browser = subscriber()
  expect((await post(page, ip, "/api/notifications/push/subscribe", { endpoint: browser.endpoint, keys: browser.keys })).status()).toBe(200)
  // 03:15 UTC, inside the default quiet hours (22:00–07:00); no other test uses this time.
  const settings = (await (await page.request.get("/api/notifications/settings", { headers: { "cf-connecting-ip": ip } })).json()).settings
  expect((await post(page, ip, "/api/notifications/settings", { ...settings, timezone: "UTC", reminderMinute: 3 * 60 + 15 })).status()).toBe(200)

  // A month later every card is due. Quiet hours: the notice waits in the app, no push.
  const day = Math.floor(Date.now() / DAY) * DAY + 30 * DAY
  await runCron(page, day + 3 * 3_600_000 + 15 * 60_000)
  const items = (await inbox(page, ip)).items
  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({ type: "review_due", data: { count: 3 } })
  expect(await received(page.request, browser.id)).toHaveLength(0)

  // The next run the same day sends nothing again.
  await runCron(page, day + 3 * 3_600_000 + 30 * 60_000)
  expect((await inbox(page, ip)).items).toHaveLength(1)

  // Without quiet hours the next day's reminder also goes out as a push.
  expect((await post(page, ip, "/api/notifications/settings", { ...settings, timezone: "UTC", reminderMinute: 3 * 60 + 15, quietStart: null, quietEnd: null })).status()).toBe(200)
  await runCron(page, day + DAY + 3 * 3_600_000 + 15 * 60_000)
  expect((await inbox(page, ip)).items).toHaveLength(2)
  const messages = await received(page.request, browser.id)
  expect(messages).toHaveLength(1)
  expect(browser.decrypt(Buffer.from(messages[0].body, "base64"))).toMatchObject({ title: "Time for a review", body: "3 cards are due. A few minutes keep them fresh.", url: "/learn" })

  // Once every sign-in method is reset (auth epoch), old subscriptions get nothing more.
  raiseAuthEpoch(account.email)
  await page.context().clearCookies()
  await runCron(page, day + 2 * DAY + 3 * 3_600_000 + 15 * 60_000)
  expect(await received(page.request, browser.id)).toHaveLength(1)
})

test("the daily reminder counts only the topics in Learn today", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  expect((await post(page, ip, "/api/sessions", learnSession())).status()).toBe(200)
  const settings = (await (await page.request.get("/api/notifications/settings", { headers: { "cf-connecting-ip": ip } })).json()).settings
  // 05:30 UTC; no other test uses this time.
  expect((await post(page, ip, "/api/notifications/settings", { ...settings, timezone: "UTC", reminderMinute: 5 * 60 + 30 })).status()).toBe(200)

  // The learner left the only started pack out: nothing is due for the reminder.
  expect((await post(page, ip, "/api/learn-today/flags-europe", { included: false })).status()).toBe(200)
  expect((await post(page, ip, "/api/learn-today/no-such-pack", { included: true })).status()).toBe(404)
  expect((await post(page, ip, "/api/learn-today/flags-europe", { included: "yes" })).status()).toBe(400)
  const day = Math.floor(Date.now() / DAY) * DAY + 30 * DAY
  await runCron(page, day + 5 * 3_600_000 + 30 * 60_000)
  expect((await inbox(page, ip)).items).toHaveLength(0)

  // Back in: the next day the three cards count again.
  expect((await post(page, ip, "/api/learn-today/flags-europe", { included: true })).status()).toBe(200)
  await runCron(page, day + DAY + 5 * 3_600_000 + 30 * 60_000)
  const items = (await inbox(page, ip)).items
  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({ type: "review_due", data: { count: 3 } })
})

test("a streak that would end tonight is worth a warning instead", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  const now = Date.now()
  expect((await post(page, ip, "/api/sessions", learnSession(now - DAY, ["fr"]))).status()).toBe(200)
  expect((await post(page, ip, "/api/sessions", learnSession(now, ["it"]))).status()).toBe(200)
  const settings = (await (await page.request.get("/api/notifications/settings", { headers: { "cf-connecting-ip": ip } })).json()).settings
  // 08:00 UTC: the two hours a reminder stays due hold no other test's cron run (03:15, 03:30, 05:30).
  expect((await post(page, ip, "/api/notifications/settings", { ...settings, timezone: "UTC", reminderMinute: 8 * 60 })).status()).toBe(200)

  // Tomorrow, before learning: two days in a row so far.
  await runCron(page, Math.floor(now / DAY) * DAY + DAY + 8 * 3_600_000)
  const items = (await inbox(page, ip)).items
  expect(items).toHaveLength(1)
  expect(items[0]).toMatchObject({ type: "streak_risk", data: { streak: 2 } })
  await page.goto("/dashboard")
  await page.getByTestId("notification-bell").click()
  await expect(page.getByTestId("notification-item")).toContainText("Your 2-day streak ends tonight")
})

test("a better gem from a time trial shows up in the inbox", async ({ page, ip, uid }) => {
  await registerWithPasskey(page, uid())
  const index = await (await page.request.get("/content/index.json")).json()
  const pack = index.packs.find((p: { id: string }) => p.id === "flags-europe")
  const items: string[] = (await (await page.request.get(pack.file)).json()).items
  const now = Date.now()
  const trial = {
    ...learnSession(),
    mode: "practice",
    format: "time-trial",
    startedAt: now - items.length * 1_000 - 1_000,
    answers: items.map((key, i) => ({
      itemKey: key,
      exerciseId: "flag-to-name",
      module: "multiple-choice",
      correct: true,
      rating: 3,
      givenKey: key,
      durationMs: 900,
      answeredAt: now - items.length * 1_000 + i * 1_000,
    })),
  }
  expect((await post(page, ip, "/api/sessions", trial)).status()).toBe(200)
  await expect.poll(async () => (await inbox(page, ip)).items.map((item) => item.type)).toEqual(["award"])
  expect((await inbox(page, ip)).items[0].data).toMatchObject({ pack: "flags-europe", tier: 5, percent: 100 })

  await page.goto("/dashboard")
  await page.getByTestId("notification-bell").click()
  await expect(page.getByTestId("notification-item")).toContainText("Diamond in Flags of Europe with 100 %.")

  // The same gem again is no news.
  expect((await post(page, ip, "/api/sessions", { ...trial, id: randomUUID() })).status()).toBe(200)
  expect((await inbox(page, ip)).items).toHaveLength(1)
})

test("a subscription still on its way when the sign-in methods are reset gets no pushes", async ({ page, ip, uid, baseURL }) => {
  await registerWithPasskey(page, uid())
  const account = await (await page.request.get("/api/auth/get-session", { headers: { "cf-connecting-ip": ip } })).json()
  const cookie = (await page.context().cookies(baseURL)).map((c) => `${c.name}=${c.value}`).join("; ")
  const browser = subscriber()
  const body = Buffer.from(JSON.stringify({ endpoint: browser.endpoint, keys: browser.keys }))

  // The old holder's request sends its body slowly; a recovery lands in between (auth epoch + 1).
  const answer = new Promise<number>((resolve, reject) => {
    const request = httpRequest(`${baseURL}/api/notifications/push/subscribe`, {
      method: "POST",
      headers: { cookie, "cf-connecting-ip": ip, "content-type": "application/json", "content-length": body.length },
    }, (response) => {
      response.resume()
      resolve(response.statusCode ?? 0)
    })
    request.on("error", reject)
    request.write(body.subarray(0, 10))
    setTimeout(() => {
      raiseAuthEpoch(account.user.email)
      request.end(body.subarray(10))
    }, 1_500)
  })
  await answer

  // The holder after the reset signs in again and sends a test notice: the old device gets nothing.
  await page.context().clearCookies()
  await signInWithPasskey(page)
  expect((await post(page, ip, "/api/notifications/test", {})).status()).toBe(200)
  await expect.poll(async () => (await inbox(page, ip)).items.length).toBe(1)
  expect(await received(page.request, browser.id)).toHaveLength(0)
})
