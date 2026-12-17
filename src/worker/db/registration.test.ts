import { describe, expect, it } from "vitest"
import { registrationOpen } from "./accounts"

// REGISTRATION_ENABLED "false" keeps sign-up open until the instance has its owner (an admin or a finished
// account), so a fresh instance can still get its first admin.

function env(registration: string, owned: boolean): Env {
  const db = { prepare: () => ({ first: async () => ({ owned: owned ? 1 : 0 }) }) }
  return { REGISTRATION_ENABLED: registration, DB: db } as unknown as Env
}

describe("registrationOpen", () => {
  it("is open unless switched off", async () => {
    expect(await registrationOpen(env("true", true))).toBe(true)
    expect(await registrationOpen(env("", true))).toBe(true)
  })

  it("lets the first account in on a closed instance", async () => {
    expect(await registrationOpen(env("false", false))).toBe(true)
  })

  it("is closed once the instance has its owner", async () => {
    expect(await registrationOpen(env("false", true))).toBe(false)
  })
})
