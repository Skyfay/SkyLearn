import { describe, expect, it } from "vitest"
import type { PrismaClient } from "../db/client"
import type { SettingRow } from "../db/notifications"
import { isPushEndpoint } from "./channels/push-endpoint"
import { notify } from "./service"
import type { Channel, Outgoing } from "./types"

describe("isPushEndpoint", () => {
  const prod = { APP_URL: "https://skylearn.app" }
  it("accepts the browsers' push services", () => {
    expect(isPushEndpoint("https://fcm.googleapis.com/fcm/send/abc", prod)).toBe(true)
    expect(isPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/abc", prod)).toBe(true)
    expect(isPushEndpoint("https://web.push.apple.com/QGx", prod)).toBe(true)
    expect(isPushEndpoint("https://wns2-db5p.notify.windows.com/w/?token=x", prod)).toBe(true)
  })

  it("refuses anything else", () => {
    expect(isPushEndpoint("http://fcm.googleapis.com/fcm/send/abc", prod)).toBe(false)
    expect(isPushEndpoint("https://fcm.googleapis.com:8443/x", prod)).toBe(false)
    expect(isPushEndpoint("https://evil.example/fcm.googleapis.com", prod)).toBe(false)
    expect(isPushEndpoint("https://fcm.googleapis.com.evil.example/x", prod)).toBe(false)
    expect(isPushEndpoint("https://user:pw@fcm.googleapis.com/x", prod)).toBe(false)
    expect(isPushEndpoint("http://localhost:9999/push", prod)).toBe(false)
    expect(isPushEndpoint("not a url", prod)).toBe(false)
  })

  it("accepts localhost only on a local instance", () => {
    expect(isPushEndpoint("http://localhost:9999/push", { APP_URL: "http://localhost:5174" })).toBe(true)
    expect(isPushEndpoint("http://10.0.0.1/push", { APP_URL: "http://localhost:5174" })).toBe(false)
  })
})

describe("notify", () => {
  const env = {} as Env
  const prisma = {} as PrismaClient

  function fakeChannel(id: Channel["id"], interruptive: boolean, log: string[], options: { fail?: boolean } = {}): Channel {
    return {
      id,
      interruptive,
      available: () => true,
      async deliver(_ctx, n) {
        if (options.fail) throw new Error("down")
        log.push(`${id}:${n.type}`)
        return "sent"
      },
    }
  }

  const settings = (overrides: Partial<SettingRow> = {}): SettingRow => ({
    userId: "u1",
    timezone: "Europe/Zurich",
    locale: "de",
    reminderMinute: 1080,
    quietStart: 22 * 60,
    quietEnd: 7 * 60,
    preferences: "{}",
    lastReminderOn: null,
    updatedAt: new Date(),
    ...overrides,
  })

  const award: Outgoing = { userId: "u1", type: "award", data: { tier: 4 }, url: null }
  const reminder: Outgoing = { userId: "u1", type: "review_due", data: { count: 3 }, url: "/learn" }
  const noon = new Date("2026-12-16T11:00:00Z")
  const night = new Date("2026-12-16T23:00:00Z")

  it("follows the preferences per type and channel", async () => {
    const log: string[] = []
    const channels = [fakeChannel("in_app", false, log), fakeChannel("push", true, log)]
    await notify(env, prisma, award, { now: noon, settings: settings(), channels })
    await notify(env, prisma, reminder, { now: noon, settings: settings({ preferences: JSON.stringify({ review_due: { in_app: false } }) }), channels })
    expect(log).toEqual(["in_app:award", "push:review_due"])
  })

  it("holds back interrupting channels in quiet hours, but not a test", async () => {
    const log: string[] = []
    const channels = [fakeChannel("in_app", false, log), fakeChannel("push", true, log)]
    const result = await notify(env, prisma, reminder, { now: night, settings: settings(), channels })
    expect(result.sent).toEqual(["in_app"])
    await notify(env, prisma, { ...reminder, type: "test" }, { now: night, settings: settings(), channels })
    expect(log).toEqual(["in_app:review_due", "in_app:test", "push:test"])
  })

  it("keeps going when a channel fails", async () => {
    const log: string[] = []
    const channels = [fakeChannel("in_app", false, log, { fail: true }), fakeChannel("push", true, log)]
    const result = await notify(env, prisma, reminder, { now: noon, settings: settings(), channels })
    expect(result.sent).toEqual(["push"])
  })

  it("skips a channel the instance has not set up", async () => {
    const log: string[] = []
    const push = { ...fakeChannel("push", true, log), available: () => false }
    const result = await notify(env, prisma, reminder, { now: noon, settings: settings(), channels: [push] })
    expect(result.sent).toEqual([])
  })
})
