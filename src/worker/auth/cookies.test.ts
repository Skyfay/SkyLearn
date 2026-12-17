import { createCookieGetter, getCookies } from "better-auth/cookies"
import { describe, expect, it } from "vitest"
import { authCookieOptions } from "./cookies"

const cookiesFor = (url: string) => {
  const options = { baseURL: url, advanced: authCookieOptions(new URL(url)) }
  const all = getCookies(options)
  const create = createCookieGetter(options)
  // The challenge cookies of two-factor, passkeys and OpenID Connect come from the same getter.
  return [all.sessionToken, all.sessionData, all.dontRememberToken, create("two_factor"), create("passkey"), create("state")]
}

describe("auth cookies", () => {
  it("are __Host- cookies on https: Secure, Path=/, no Domain", () => {
    for (const cookie of cookiesFor("https://learn.example.com")) {
      expect(cookie.name).toMatch(/^__Host-better-auth\./)
      expect(cookie.attributes).toMatchObject({ secure: true, path: "/", httpOnly: true, sameSite: "lax" })
      expect(cookie.attributes).not.toHaveProperty("domain")
    }
  })

  it("keep plain names on http, where a browser refuses Secure cookies", () => {
    for (const cookie of cookiesFor("http://localhost:5173")) {
      expect(cookie.name).toMatch(/^better-auth\./)
      expect(cookie.attributes.secure).toBe(false)
    }
  })
})
