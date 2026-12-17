import { afterEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import { randomUuid } from "./uuid"

describe("randomUuid", () => {
  afterEach(() => vi.unstubAllGlobals())

  it("makes valid v4 UUIDs without crypto.randomUUID (plain http)", () => {
    const real = globalThis.crypto
    vi.stubGlobal("crypto", { getRandomValues: (array: Uint8Array<ArrayBuffer>) => real.getRandomValues(array) })
    const ids = new Set(Array.from({ length: 50 }, () => randomUuid()))
    expect(ids.size).toBe(50)
    for (const id of ids) {
      expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
      expect(z.uuid().safeParse(id).success).toBe(true)
    }
  })
})
