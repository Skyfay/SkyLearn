import { describe, expect, it } from "vitest"
import { generateRecoveryCodes, hashRecoveryCode, normalizeRecoveryCode } from "./recovery-codes"

describe("recovery codes", () => {
  it("generates ten distinct codes in the xxxx-xxxx-xxxx format", () => {
    const codes = generateRecoveryCodes()
    expect(codes).toHaveLength(10)
    expect(new Set(codes).size).toBe(10)
    for (const code of codes) expect(code).toMatch(/^[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}$/)
  })

  it("normalizes typed input and rejects anything else", () => {
    expect(normalizeRecoveryCode(" AB12-cd34-EF56 ")).toBe("ab12cd34ef56")
    expect(normalizeRecoveryCode("ab1l cdo4 ef5i")).toBe("ab11cd04ef51")
    expect(normalizeRecoveryCode("ab12-cd34")).toBeNull()
    expect(normalizeRecoveryCode("ab12-cd34-ef5u")).toBeNull()
    expect(normalizeRecoveryCode("ab12-cd34-ef5!")).toBeNull()
  })

  it("hashes with the secret, so the same code under another secret differs", async () => {
    const a = await hashRecoveryCode("secret-a", "ab12cd34ef56")
    expect(a).toMatch(/^[0-9a-f]{64}$/)
    expect(await hashRecoveryCode("secret-a", "ab12cd34ef56")).toBe(a)
    expect(await hashRecoveryCode("secret-b", "ab12cd34ef56")).not.toBe(a)
  })
})
