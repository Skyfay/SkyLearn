import { createECDH, randomBytes, randomUUID } from "node:crypto"
import type { Page } from "@playwright/test"
import { MOCK_PUSH_PORT } from "./env.mjs"
import { expect, registerWithPasskey, test, uniqueIp } from "./fixtures"

// Two accounts side by side: whatever one of them sends, it never reads or changes the other's
// progress, notifications, passkeys or sessions. The ids used here are the other account's real
// ones, as if they had leaked.

const PUSH = `http://127.0.0.1:${MOCK_PUSH_PORT}`

interface Learner {
  page: Page
  ip: string
}

function headers(learner: Learner) {
  return { "cf-connecting-ip": learner.ip, "content-type": "application/json", origin: new URL(learner.page.url()).origin }
}

function get(learner: Learner, path: string) {
  return learner.page.request.get(path, { headers: headers(learner) })
}

function post(learner: Learner, path: string, data: unknown = {}) {
  return learner.page.request.post(path, { data, headers: headers(learner) })
}

async function json<T>(response: Promise<{ status(): number; json(): Promise<unknown> }>, status = 200): Promise<T> {
  const answer = await response
  expect(answer.status()).toBe(status)
  return (await answer.json()) as T
}

function session(id = randomUUID()) {
  const at = Date.now() - 10_000
  return {
    id,
    packId: "flags-europe",
    mode: "learn",
    startedAt: at - 2_000,
    finishedAt: at,
    locale: "en",
    contentVersion: 1,
    utcOffset: 60,
    answers: [{ itemKey: "ro", exerciseId: "flag-to-name", module: "multiple-choice", correct: true, rating: 3, givenKey: "ro", durationMs: 1_500, answeredAt: at }],
  }
}

function pushSubscription() {
  const ecdh = createECDH("prime256v1")
  ecdh.generateKeys()
  return { endpoint: `${PUSH}/push/${randomUUID()}`, keys: { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") } }
}

async function twoLearners(page: Page, ip: string, uid: () => string, newDevice: () => Promise<Page>): Promise<[Learner, Learner]> {
  await registerWithPasskey(page, uid())
  const other = await newDevice()
  await registerWithPasskey(other, uid())
  return [{ page, ip }, { page: other, ip: uniqueIp(`${ip}-other`) }]
}

test("progress, statistics and learn-today choices stay with their account", async ({ page, ip, uid, newDevice }) => {
  const [owner, other] = await twoLearners(page, ip, uid, newDevice)
  const stored = session()
  expect((await json<{ status: string }>(post(owner, "/api/sessions", stored))).status).toBe("saved")
  await json(post(owner, "/api/learn-today/flags-europe", { included: false }))

  await json(post(owner, "/api/pack-settings/flags-europe", { answer: "type-in" }))

  // The other account sees none of it.
  expect(await json(get(other, "/api/pack-settings"))).toEqual({ settings: {} })
  const { cards } = await json<{ cards: unknown[] }>(get(other, "/api/progress/countries"))
  expect(cards).toEqual([])
  const bests = await json<Record<string, unknown>>(get(other, "/api/bests/flags-europe"))
  expect(JSON.stringify(bests)).not.toContain("flag-to-name")
  const stats = await json<{ days: unknown[] }>(get(other, "/api/stats"))
  expect(stats.days ?? []).toEqual([])
  expect(JSON.stringify(await json(get(other, "/api/learn-today")))).not.toContain("flags-europe")

  // Uploading under the owner's session id stores nothing and changes nothing for the owner.
  const base = session(stored.id)
  const reused = { ...base, answers: base.answers.map((answer) => ({ ...answer, correct: false, rating: 1, givenKey: "td" })) }
  expect((await post(other, "/api/sessions", reused)).status()).toBe(409)
  expect((await json<{ cards: unknown[] }>(get(other, "/api/progress/countries"))).cards).toEqual([])
  const own = await json<{ cards: { itemKey: string; reps: number; wrongCount: number }[] }>(get(owner, "/api/progress/countries"))
  expect(own.cards.find((card) => card.itemKey === "ro")).toMatchObject({ reps: 1, wrongCount: 0 })
})

test("notifications, their settings and push subscriptions stay with their account", async ({ page, ip, uid, newDevice }) => {
  const [owner, other] = await twoLearners(page, ip, uid, newDevice)
  const { settings } = await json<{ settings: Record<string, unknown> }>(get(owner, "/api/notifications/settings"))
  await json(post(owner, "/api/notifications/settings", { ...settings, timezone: "Pacific/Auckland", reminderMinute: 5 * 60 }))
  await json(post(owner, "/api/notifications/test"))
  const browser = pushSubscription()
  await json(post(owner, "/api/notifications/push/subscribe", browser))

  const inbox = await json<{ items: unknown[]; unread: number; context: unknown }>(get(other, "/api/notifications"))
  expect(inbox).toMatchObject({ items: [], unread: 0 })
  const theirs = await json<{ settings: { timezone: string | null; reminderMinute: number }; push: { subscriptions: number } }>(get(other, "/api/notifications/settings"))
  expect(theirs.settings.timezone).not.toBe("Pacific/Auckland")
  expect(theirs.settings.reminderMinute).not.toBe(5 * 60)
  expect(theirs.push.subscriptions).toBe(0)

  // Knowing the owner's push endpoint neither reveals nor removes it.
  expect(await json(post(other, "/api/notifications/push/status", { endpoint: browser.endpoint }))).toEqual({ subscribed: false })
  await json(post(other, "/api/notifications/push/unsubscribe", { endpoint: browser.endpoint }))
  await json(post(other, "/api/notifications/read"))
  expect(await json(post(owner, "/api/notifications/push/status", { endpoint: browser.endpoint }))).toEqual({ subscribed: true })
  expect((await json<{ unread: number }>(get(owner, "/api/notifications"))).unread).toBe(1)

  // Knowing the id of the owner's notice does not delete it, nor does clearing one's own inbox.
  const [notice] = (await json<{ items: { id: string }[] }>(get(owner, "/api/notifications"))).items
  expect((await post(other, "/api/notifications/delete", { id: notice.id })).status()).toBe(404)
  await json(post(other, "/api/notifications/clear"))
  expect((await json<{ items: { id: string }[] }>(get(owner, "/api/notifications"))).items.map((item) => item.id)).toEqual([notice.id])
})

test("passkeys and sessions of another account cannot be renamed, removed or ended", async ({ page, ip, uid, newDevice }) => {
  const [owner, other] = await twoLearners(page, ip, uid, newDevice)
  const [passkey] = await json<{ id: string }[]>(get(owner, "/api/auth/passkey/list-user-passkeys"))
  const sessions = await json<{ token: string }[]>(get(owner, "/api/auth/list-sessions"))

  expect((await post(other, "/api/auth/passkey/update-passkey", { id: passkey.id, name: "taken" })).status()).not.toBe(200)
  expect((await post(other, "/api/auth/passkey/delete-passkey", { id: passkey.id })).status()).not.toBe(200)
  for (const { token } of sessions) await post(other, "/api/auth/revoke-session", { token })
  // The other account's own lists hold only its own passkey and session.
  const otherKeys = await json<{ id: string }[]>(get(other, "/api/auth/passkey/list-user-passkeys"))
  expect(otherKeys.map((key) => key.id)).not.toContain(passkey.id)
  const otherSessions = await json<{ token: string }[]>(get(other, "/api/auth/list-sessions"))
  expect(otherSessions.map((s) => s.token)).not.toContain(sessions[0].token)

  // The owner is still signed in with the same passkey, under the same name.
  const after = await json<{ id: string; name?: string | null }[]>(get(owner, "/api/auth/passkey/list-user-passkeys"))
  expect(after).toHaveLength(1)
  expect(after[0]).toMatchObject({ id: passkey.id })
  expect(after[0].name).not.toBe("taken")
  expect((await json<{ user: { id: string } } | null>(get(owner, "/api/auth/get-session")))?.user.id).toBeTruthy()
})

test("an account without the admin role reaches no admin data of another account", async ({ page, ip, uid, newDevice }) => {
  const [owner, other] = await twoLearners(page, ip, uid, newDevice)
  const { user } = await json<{ user: { id: string } }>(get(owner, "/api/auth/get-session"))
  for (const path of ["/api/admin/overview", "/api/admin/users", `/api/admin/users/${user.id}`, "/api/admin/legal"]) {
    expect((await get(other, path)).status()).toBe(403)
  }
  for (const action of ["ban", "unban", "revoke-sessions", "delete"]) {
    expect((await post(other, `/api/admin/users/${user.id}/${action}`, {})).status()).toBe(403)
  }
  expect((await post(other, `/api/admin/users/${user.id}/role`, { role: "admin" })).status()).toBe(403)
  expect((await json<{ user: { id: string } } | null>(get(owner, "/api/auth/get-session")))?.user.id).toBe(user.id)
})
