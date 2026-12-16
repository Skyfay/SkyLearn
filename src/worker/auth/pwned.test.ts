import { describe, expect, it } from "vitest"
import { isPwnedPassword } from "./pwned"

// SHA-1("password") = 5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8
const fakeRange = (body: string, seen: string[] = []) =>
  (async (url: string | URL | Request) => {
    seen.push(String(url))
    return new Response(body)
  }) as typeof fetch

describe("isPwnedPassword", () => {
  it("sends only the 5-character prefix and finds the suffix", async () => {
    const seen: string[] = []
    const hit = await isPwnedPassword("password", fakeRange("1E4C9B93F3F0682250B6CF8331B7EE68FD8:9545824\nABC:0", seen))
    expect(hit).toBe(true)
    expect(seen).toEqual(["https://api.pwnedpasswords.com/range/5BAA6"])
  })

  it("ignores padding entries with count 0 and other suffixes", async () => {
    expect(await isPwnedPassword("password", fakeRange("1E4C9B93F3F0682250B6CF8331B7EE68FD8:0\nFFFF:3"))).toBe(false)
  })

  it("lets the password through when the service fails", async () => {
    const failing = (async () => {
      throw new Error("offline")
    }) as typeof fetch
    expect(await isPwnedPassword("password", failing)).toBe(false)
  })
})
