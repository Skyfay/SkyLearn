import { describe, expect, it } from "vitest"
import { buildMime, cleanDisplayName, encodeHeader, formatAddress, type Envelope } from "./message"

const envelope: Envelope = {
  from: { email: "no-reply@example.com", name: "SkyLearn" },
  replyTo: "support@example.com",
  to: "ada@example.com",
  subject: "Your code",
  text: "Your code:\n\n123456",
  html: "<p>Your code: <b>123456</b></p>",
}
const fixed = { date: new Date("2026-12-17T10:00:00Z"), messageId: "id-1@example.com", boundary: "BOUNDARY" }

/** The decoded bodies of a message built by buildMime. */
function bodies(message: string): string[] {
  return [...message.matchAll(/Content-Transfer-Encoding: base64\r\n\r\n([A-Za-z0-9+/=\r\n]+?)(?:\r\n--|$)/g)].map((m) =>
    new TextDecoder().decode(Uint8Array.from(atob(m[1].replace(/\r\n/g, "")), (c) => c.charCodeAt(0))),
  )
}

describe("addresses", () => {
  it("writes a plain name as it is and quotes one with special characters", () => {
    expect(formatAddress("a@example.com", "SkyLearn")).toBe("SkyLearn <a@example.com>")
    expect(formatAddress("a@example.com", "Lern-App Zürich")).toBe("Lern-App Zürich <a@example.com>")
    expect(formatAddress("a@example.com", 'Sky "Learn", Inc.')).toBe('"Sky \\"Learn\\", Inc." <a@example.com>')
    expect(formatAddress("a@example.com", "")).toBe("a@example.com")
  })

  it("removes line breaks and control characters from names", () => {
    expect(cleanDisplayName("Sky\r\nBcc: x@example.com")).toBe("Sky Bcc: x@example.com")
    expect(cleanDisplayName("a".repeat(100))).toHaveLength(64)
  })
})

describe("encoded headers", () => {
  it("leaves printable ASCII alone", () => {
    expect(encodeHeader("Your code")).toBe("Your code")
  })

  it("encodes anything else as UTF-8 words of at most 75 characters", () => {
    const value = "Dein Bestätigungscode für SkyLearn – gültig zehn Minuten, bitte nicht weitergeben"
    const encoded = encodeHeader(value)
    const words = encoded.split("\r\n ")
    expect(words.length).toBeGreaterThan(1)
    for (const word of words) {
      expect(word).toMatch(/^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/)
      expect(word.length).toBeLessThanOrEqual(75)
    }
    const decoded = words.map((w) => new TextDecoder().decode(Uint8Array.from(atob(w.slice(10, -2)), (c) => c.charCodeAt(0)))).join("")
    expect(decoded).toBe(value)
  })
})

describe("MIME message", () => {
  it("has the headers and both parts", () => {
    const message = buildMime(envelope, fixed)
    const [head] = message.split("\r\n\r\n")
    expect(head.split("\r\n")).toEqual([
      'From: "SkyLearn" <no-reply@example.com>',
      "To: <ada@example.com>",
      "Reply-To: <support@example.com>",
      "Subject: Your code",
      "Date: Thu, 17 Dec 2026 10:00:00 +0000",
      "Message-ID: <id-1@example.com>",
      "MIME-Version: 1.0",
      'Content-Type: multipart/alternative; boundary="BOUNDARY"',
    ])
    expect(message).toContain("--BOUNDARY\r\nContent-Type: text/plain; charset=UTF-8")
    expect(message).toContain("--BOUNDARY\r\nContent-Type: text/html; charset=UTF-8")
    expect(message.endsWith("--BOUNDARY--\r\n")).toBe(true)
    expect(bodies(message)).toEqual([envelope.text, envelope.html])
  })

  it("uses only CRLF line ends and lines of at most 78 characters", () => {
    const message = buildMime({ ...envelope, text: "x".repeat(500) }, fixed)
    expect(message.replace(/\r\n/g, "")).not.toMatch(/[\r\n]/)
    for (const line of message.split("\r\n")) expect(line.length).toBeLessThanOrEqual(78)
  })

  it("sends text alone when there is no HTML", () => {
    const message = buildMime({ ...envelope, html: undefined }, fixed)
    expect(message).not.toContain("multipart")
    expect(message).toContain("Content-Type: text/plain; charset=UTF-8")
    expect(bodies(message)).toEqual([envelope.text])
  })

  it("leaves out Reply-To when there is none", () => {
    expect(buildMime({ ...envelope, replyTo: null }, fixed)).not.toContain("Reply-To")
  })

  it("keeps a subject or name with line breaks in its own header", () => {
    const message = buildMime({ ...envelope, subject: "Hi\r\nBcc: evil@example.com", from: { ...envelope.from, name: "A\nBcc: evil@example.com" } }, fixed)
    const head = message.split("\r\n\r\n")[0].split("\r\n")
    expect(head.some((line) => line.startsWith("Bcc:"))).toBe(false)
    expect(head).toContain("Subject: Hi Bcc: evil@example.com")
  })

  it("encodes a sender name with umlauts", () => {
    const message = buildMime({ ...envelope, from: { ...envelope.from, name: "Lernen Zürich" } }, fixed)
    expect(message).toMatch(/^From: =\?UTF-8\?B\?[A-Za-z0-9+/=]+\?= <no-reply@example.com>\r\n/)
  })

  it("makes its own Message-ID on the sender's domain", () => {
    expect(buildMime(envelope)).toMatch(/Message-ID: <[0-9a-f-]+@example\.com>/)
  })
})
