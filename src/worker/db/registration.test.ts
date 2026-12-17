import { describe, expect, it } from "vitest"
import { registrationOpen } from "./accounts"

// REGISTRATION "closed" keeps sign-up open until the instance has its owner (an admin or a finished
// account), so a fresh instance can still get its first admin.

function env(registration: string, owned: boolean): Env {
  const db = { prepare: () => ({ first: async () => ({ owned: owned ? 1 : 0 }) }) }
  return { REGISTRATION: registration, DB: db } as unknown as Env
}

describe("registrationOpen", () => {
  it("is open unless closed", async () => {
    expect(await registrationOpen(env("open", true))).toBe(true)
    expect(await registrationOpen(env("", true))).toBe(true)
  })

  it("lets the first account in on a closed instance", async () => {
    expect(await registrationOpen(env("closed", false))).toBe(true)
  })

  it("is closed once the instance has its owner", async () => {
    expect(await registrationOpen(env("closed", true))).toBe(false)
  })
})
