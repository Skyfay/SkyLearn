import { describe, expect, it } from "vitest"
import type { MailContext } from "./context"
import { mailLogoUrl } from "./context"
import { accentColors, mix } from "./layout"
import { accountExistsMail, describeDevice, formatTime, newSignInMail, registrationCodeMail, testMail, type SignInDetails } from "./templates"

const ctx = (locale: "en" | "de", extra: Partial<MailContext> = {}): MailContext => ({
  locale,
  app: "SkyLearn",
  appUrl: "https://skylearn.app",
  logoUrl: "https://skylearn.app/icons/mail-logo.png",
  accent: "indigo",
  accentForeground: null,
  support: "support@skylearn.app",
  privacyUrl: "https://skylearn.app/privacy",
  ...extra,
})

const MAC_CHROME = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"

const signIn: SignInDetails = {
  name: "manu",
  userAgent: MAC_CHROME,
  ip: "203.0.113.42",
  location: "Zurich, Schweiz",
  time: new Date("2026-12-17T22:37:00Z"),
  timeZone: "Europe/Zurich",
  method: { kind: "passkey" },
}

describe("mail layout", () => {
  it("writes the code mail as a table layout with a dark mode and a text version", () => {
    const mail = registrationCodeMail("ada@example.com", "330163", ctx("de"))
    expect(mail.subject).toBe("Bestätige deine E-Mail-Adresse für SkyLearn")
    expect(mail.html).toMatch(/^<!DOCTYPE html>/)
    expect(mail.html).toContain('<html lang="de">')
    expect(mail.html).toContain('<meta name="color-scheme" content="light dark">')
    expect(mail.html).toContain("@media (prefers-color-scheme: dark)")
    expect(mail.html).toContain('role="presentation"')
    expect(mail.html).toContain('<img src="https://skylearn.app/icons/mail-logo.png"')
    expect(mail.html).not.toContain("<svg")
    expect(mail.html).toContain(">330163</td>")
    expect(mail.text).toContain("330163")
    expect(mail.text).toContain("Gib diesen Code in SkyLearn ein")
    expect(mail.text).toContain("Fragen? Schreib an support@skylearn.app.")
    expect(mail.html).toContain('<a href="mailto:support@skylearn.app"')
    expect(mail.html).toContain(">Datenschutz</a>")
  })

  it("escapes what the operator and the request control", () => {
    const mail = registrationCodeMail("ada@example.com", "123456", ctx("en", { app: '<b>"Evil"</b>' }))
    expect(mail.html).not.toContain("<b>\"Evil\"</b>")
    expect(mail.html).toContain("&#60;b&#62;&#34;Evil&#34;&#60;/b&#62;")
    const alert = newSignInMail("ada@example.com", { ...signIn, userAgent: "<script>alert(1)</script>", location: "<img>" }, ctx("en"))
    expect(alert.html).not.toContain("<script>")
    expect(alert.html).not.toContain("<img>")
  })

  it("leaves out the support line, the privacy link and the logo when the instance has none", () => {
    const mail = testMail("ada@example.com", ctx("en", { support: null, privacyUrl: null, logoUrl: null }))
    expect(mail.subject).toBe("SkyLearn: test mail")
    expect(mail.html).not.toContain("mailto:")
    expect(mail.html).not.toContain("<img")
    expect(mail.text).not.toContain("Questions?")
    expect(mail.text).toContain("can send email")
  })

  it("links the sign-in page in the language of the mail", () => {
    expect(accountExistsMail("a@example.com", ctx("de")).html).toContain('href="https://skylearn.app/de/login"')
    expect(accountExistsMail("a@example.com", ctx("en")).text).toContain("Sign in: https://skylearn.app/login")
  })

  it("follows the instance's accent", () => {
    const indigo = accentColors({ accent: "indigo", accentForeground: null })
    expect(indigo.base).toBe("#5b5ef0")
    const custom = accentColors({ accent: "#ffcc00", accentForeground: "#111111" })
    expect(custom.base).toBe("#ffcc00")
    expect(custom.foreground).toBe("#111111")
    expect(mix("#ffffff", "#000000", 0.5)).toBe("#808080")
    expect(accountExistsMail("a@example.com", ctx("en", { accent: "#ffcc00", accentForeground: "#111111" })).html).toContain("background:#ffcc00")
  })
})

describe("new sign-in mail", () => {
  it("lists device, system, place, address, time and method", () => {
    const mail = newSignInMail("ada@example.com", signIn, ctx("de"))
    expect(mail.subject).toBe("Neue Anmeldung bei SkyLearn: Chrome auf Mac")
    for (const part of ["Hallo manu,", "Chrome 131 auf Mac", "macOS", "Zurich, Schweiz", "203.0.113.42", "Passkey", "Warst du das nicht?"]) {
      expect(mail.text).toContain(part)
    }
    expect(mail.text).toContain("23:37")
    expect(mail.html).toContain('href="https://skylearn.app/de/settings?section=security"')
    expect(mail.text).toContain("Konto jetzt sichern: https://skylearn.app/de/settings?section=security")
  })

  it("leaves out the place where it is not known and names the provider", () => {
    const mail = newSignInMail("ada@example.com", { ...signIn, location: null, method: { kind: "provider", name: "Pocket ID" } }, ctx("en"))
    expect(mail.text).not.toContain("Location")
    expect(mail.text).not.toContain("estimated from the IP")
    expect(mail.text).toMatch(/Signed in with\s+Pocket ID/)
  })

  it("copes without a user agent", () => {
    const mail = newSignInMail("ada@example.com", { ...signIn, userAgent: null, ip: null }, ctx("en"))
    expect(mail.subject).toBe("New sign-in to SkyLearn: Unknown")
    expect(mail.text).toMatch(/Device\s+Unknown/)
  })
})

describe("mail helpers", () => {
  it("describes devices", () => {
    expect(describeDevice(MAC_CHROME, { locale: "en" })).toEqual({ short: "Chrome on Mac", long: "Chrome 131 on Mac" })
    expect(describeDevice("curl/8.0", { locale: "en" })).toEqual({ short: null, long: null })
  })

  it("formats the time in the user's zone and falls back to UTC", () => {
    const at = new Date("2026-12-17T22:37:00Z")
    expect(formatTime(at, "Europe/Zurich", "de")).toMatch(/17\. Dezember 2026.*23:37/)
    expect(formatTime(at, "Not/AZone", "en")).toMatch(/22:37|10:37/)
    expect(formatTime(at, null, "en")).toContain("UTC")
  })

  it("uses the built-in PNG or an operator's raster logo, never an SVG", () => {
    expect(mailLogoUrl({ logoUrl: null }, "https://a.example")).toBe("https://a.example/icons/mail-logo.png")
    expect(mailLogoUrl({ logoUrl: "https://cdn.example/logo.png" }, "https://a.example")).toBe("https://cdn.example/logo.png")
    expect(mailLogoUrl({ logoUrl: "/brand/me.jpg" }, "https://a.example")).toBe("https://a.example/brand/me.jpg")
    expect(mailLogoUrl({ logoUrl: "https://cdn.example/logo.svg" }, "https://a.example")).toBeNull()
  })
})
