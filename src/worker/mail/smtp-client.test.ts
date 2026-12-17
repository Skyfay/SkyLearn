import { describe, expect, it } from "vitest"
import type { SmtpSettings } from "./config"
import type { Envelope } from "./message"
import { dotStuff, SmtpError, smtpSend, type SmtpSocket } from "./smtp-client"

// A scripted SMTP server on in-memory streams: it answers like a real one (greeting, EHLO with
// extensions, STARTTLS, AUTH PLAIN and LOGIN, MAIL, RCPT, DATA, QUIT) and records what it got.

interface ServerOptions {
  /** Extensions before and after STARTTLS (or on an implicit TLS connection). */
  plainCaps?: string[]
  tlsCaps?: string[]
  user?: string
  password?: string
  /** Replies that replace the normal one for a command (matched by its first word, upper-case). */
  replies?: Record<string, string>
  /** Never says anything (for the timeout). */
  silent?: boolean
  /** Closes the connection right after the greeting. */
  hangUp?: boolean
}

const encoder = new TextEncoder()
const decode = (b64: string) => new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))

class FakeServer {
  /** Every command line the client sent, with "[tls] " in front once the connection was encrypted. */
  commands: string[] = []
  messages: string[] = []
  connections = 0
  closed = 0
  private tls = false

  constructor(private options: ServerOptions = {}) {}

  connect = (settings: SmtpSettings): SmtpSocket => {
    this.connections++
    this.tls = settings.security === "tls"
    return this.open(true)
  }

  private open(greet: boolean): SmtpSocket {
    const down = new TransformStream<Uint8Array, Uint8Array>()
    const up = new TransformStream<Uint8Array, Uint8Array>()
    const writer = down.writable.getWriter()
    const send = (text: string) => void writer.write(encoder.encode(text)).catch(() => undefined)
    const socket: SmtpSocket = {
      readable: down.readable,
      writable: up.writable,
      startTls: () => {
        this.tls = true
        return this.open(false)
      },
      close: async () => {
        this.closed++
        await writer.close().catch(() => undefined)
      },
    }
    const reader = up.readable.getReader()
    const hangUp = () => {
      void writer.close().catch(() => undefined)
      void reader.cancel().catch(() => undefined)
    }
    void this.serve(reader, send, greet, hangUp)
    return socket
  }

  private async serve(reader: ReadableStreamDefaultReader<Uint8Array>, send: (text: string) => void, greet: boolean, hangUp: () => void) {
    const o = this.options
    if (o.silent) return
    if (greet) send("220 mail.test ESMTP ready\r\n")
    if (o.hangUp) return hangUp()
    const decoder = new TextDecoder()
    let buffer = ""
    let data: string | null = null
    let login: "user" | "password" | null = null
    let loginUser = ""
    for (;;) {
      const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }))
      if (done) return
      buffer += decoder.decode(value, { stream: true })
      let end: number
      while ((end = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, end)
        buffer = buffer.slice(end + 2)
        if (data !== null) {
          if (line === ".") {
            this.messages.push(data)
            data = null
            send(o.replies?.MESSAGE ?? "250 2.0.0 queued\r\n")
          } else data += `${line}\r\n`
          continue
        }
        this.commands.push(`${this.tls ? "[tls] " : ""}${line}`)
        if (login === "user") {
          loginUser = decode(line)
          login = "password"
          send("334 UGFzc3dvcmQ6\r\n")
          continue
        }
        if (login === "password") {
          login = null
          send(loginUser === o.user && decode(line) === o.password ? "235 2.7.0 ok\r\n" : "535 5.7.8 bad credentials\r\n")
          continue
        }
        const verb = line.split(" ")[0].toUpperCase()
        const override = o.replies?.[verb]
        if (override) {
          send(override)
          continue
        }
        switch (verb) {
          case "EHLO": {
            const caps = this.tls ? (o.tlsCaps ?? ["AUTH PLAIN LOGIN", "SIZE 10240000"]) : (o.plainCaps ?? ["STARTTLS", "SIZE 10240000"])
            send(["mail.test greets you", ...caps].map((cap, i, all) => `250${i === all.length - 1 ? " " : "-"}${cap}\r\n`).join(""))
            break
          }
          case "STARTTLS":
            send("220 2.0.0 go ahead\r\n")
            return // the client continues on the upgraded socket
          case "AUTH": {
            const [, mechanism, initial] = line.split(" ")
            if (mechanism === "LOGIN") {
              login = "user"
              send("334 VXNlcm5hbWU6\r\n")
            } else {
              const [, user, password] = decode(initial).split("\0")
              send(user === o.user && password === o.password ? "235 2.7.0 ok\r\n" : "535 5.7.8 bad credentials\r\n")
            }
            break
          }
          case "MAIL":
          case "RCPT":
            send("250 2.1.0 ok\r\n")
            break
          case "DATA":
            data = ""
            send("354 end with <CRLF>.<CRLF>\r\n")
            break
          case "QUIT":
            send("221 2.0.0 bye\r\n")
            return hangUp()
          default:
            send("500 5.5.1 unknown command\r\n")
        }
      }
    }
  }
}

const envelope: Envelope = {
  from: { email: "no-reply@example.com", name: "SkyLearn" },
  replyTo: "support@example.com",
  to: "ada@example.com",
  subject: "Your code",
  text: "Your code: 123456",
  html: "<p>123456</p>",
}
const settings = (extra: Partial<SmtpSettings> = {}): SmtpSettings => ({
  host: "smtp.example.com",
  port: 587,
  security: "starttls",
  user: "me@example.com",
  password: "pa:ss word",
  ...extra,
})
const options = { clientName: "learn.example.com", timeoutMs: 2_000 }

async function failure(promise: Promise<unknown>): Promise<SmtpError> {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  )
  expect(error).toBeInstanceOf(SmtpError)
  return error as SmtpError
}

describe("SMTP client", () => {
  it("sends over STARTTLS with AUTH PLAIN, and signs in only once encrypted", async () => {
    const server = new FakeServer({ user: "me@example.com", password: "pa:ss word" })
    await smtpSend(server.connect, settings(), envelope, options)
    expect(server.commands).toEqual([
      "EHLO learn.example.com",
      "STARTTLS",
      "[tls] EHLO learn.example.com",
      `[tls] AUTH PLAIN ${btoa("\0me@example.com\0pa:ss word")}`,
      "[tls] MAIL FROM:<no-reply@example.com>",
      "[tls] RCPT TO:<ada@example.com>",
      "[tls] DATA",
      "[tls] QUIT",
    ])
    expect(server.messages).toHaveLength(1)
    expect(server.messages[0]).toContain("To: <ada@example.com>")
    expect(server.messages[0]).toContain("Reply-To: <support@example.com>")
    expect(server.closed).toBe(1)
  })

  it("uses AUTH LOGIN when the server offers only that", async () => {
    const server = new FakeServer({ user: "me@example.com", password: "pa:ss word", tlsCaps: ["AUTH LOGIN"] })
    await smtpSend(server.connect, settings(), envelope, options)
    expect(server.commands.slice(3, 6)).toEqual(["[tls] AUTH LOGIN", `[tls] ${btoa("me@example.com")}`, `[tls] ${btoa("pa:ss word")}`])
    expect(server.messages).toHaveLength(1)
  })

  it("reads the old AUTH=… form of the extension", async () => {
    const server = new FakeServer({ user: "me@example.com", password: "pa:ss word", tlsCaps: ["AUTH=LOGIN"] })
    await smtpSend(server.connect, settings(), envelope, options)
    expect(server.commands).toContain("[tls] AUTH LOGIN")
  })

  it("starts encrypted with implicit TLS and sends no STARTTLS", async () => {
    const server = new FakeServer({ user: "me@example.com", password: "pa:ss word" })
    await smtpSend(server.connect, settings({ security: "tls", port: 465 }), envelope, options)
    expect(server.commands[0]).toBe("[tls] EHLO learn.example.com")
    expect(server.commands.some((c) => c.includes("STARTTLS"))).toBe(false)
    expect(server.messages).toHaveLength(1)
  })

  it("sends without TLS and without signing in when told so (a local relay)", async () => {
    const server = new FakeServer()
    await smtpSend(server.connect, settings({ security: "none", user: null, password: null }), envelope, options)
    expect(server.commands).toEqual(["EHLO learn.example.com", "MAIL FROM:<no-reply@example.com>", "RCPT TO:<ada@example.com>", "DATA", "QUIT"])
  })

  it("stops before any credential when STARTTLS is missing", async () => {
    const server = new FakeServer({ plainCaps: ["AUTH PLAIN LOGIN"], user: "me@example.com", password: "pa:ss word" })
    const error = await failure(smtpSend(server.connect, settings(), envelope, options))
    expect(error.message).toMatch(/does not offer STARTTLS/)
    expect(server.commands).toEqual(["EHLO learn.example.com"])
    expect(server.closed).toBe(1)
  })

  it("reports a refused sign-in with the server's code, never with the password", async () => {
    const server = new FakeServer({ user: "me@example.com", password: "other" })
    const error = await failure(smtpSend(server.connect, settings(), envelope, options))
    expect(error.replyCode).toBe(535)
    expect(error.message).toMatch(/refused the sign-in/)
    expect(error.message).not.toContain("pa:ss word")
    expect(error.message).not.toContain(btoa("\0me@example.com\0pa:ss word"))
    expect(server.commands.some((c) => c.includes("MAIL FROM"))).toBe(false)
  })

  it("fails when the server offers no sign-in it knows", async () => {
    const server = new FakeServer({ tlsCaps: ["AUTH CRAM-MD5"] })
    const error = await failure(smtpSend(server.connect, settings(), envelope, options))
    expect(error.message).toMatch(/neither AUTH PLAIN nor AUTH LOGIN/)
  })

  it("reports a refused recipient and a refused message", async () => {
    const recipient = new FakeServer({ user: "me@example.com", password: "pa:ss word", replies: { RCPT: "550 5.1.1 no such user\r\n" } })
    expect((await failure(smtpSend(recipient.connect, settings(), envelope, options))).replyCode).toBe(550)
    const message = new FakeServer({ user: "me@example.com", password: "pa:ss word", replies: { MESSAGE: "554 5.7.1 spam\r\n" } })
    const error = await failure(smtpSend(message.connect, settings(), envelope, options))
    expect(error.replyCode).toBe(554)
    expect(error.message).toMatch(/refused the message/)
  })

  it("reports a refused greeting or EHLO", async () => {
    const server = new FakeServer({ replies: { EHLO: "554 5.7.1 go away\r\n" } })
    expect((await failure(smtpSend(server.connect, settings(), envelope, options))).replyCode).toBe(554)
  })

  it("does not mind a server that refuses QUIT once the mail is accepted", async () => {
    const server = new FakeServer({ user: "me@example.com", password: "pa:ss word", replies: { QUIT: "500 what\r\n" } })
    await smtpSend(server.connect, settings(), envelope, options)
    expect(server.messages).toHaveLength(1)
  })

  it("gives up on a server that does not answer and closes the socket", async () => {
    const server = new FakeServer({ silent: true })
    const started = Date.now()
    const error = await failure(smtpSend(server.connect, settings(), envelope, { ...options, timeoutMs: 100 }))
    expect(error.message).toMatch(/did not answer in time/)
    expect(Date.now() - started).toBeLessThan(1_000)
    expect(server.closed).toBe(1)
  })

  it("reports a server that hangs up", async () => {
    const server = new FakeServer({ hangUp: true })
    expect((await failure(smtpSend(server.connect, settings(), envelope, options))).message).toMatch(/closed the connection/)
  })

  it("refuses a reply that is not SMTP", async () => {
    const server = new FakeServer({ replies: { EHLO: "HTTP/1.1 400 Bad Request\r\n" } })
    expect((await failure(smtpSend(server.connect, settings(), envelope, options))).message).toMatch(/Unexpected reply/)
  })

  it("uses a safe EHLO name", async () => {
    const server = new FakeServer()
    await smtpSend(server.connect, settings({ security: "none", user: null, password: null }), envelope, { ...options, clientName: "bad name\r\nRSET" })
    expect(server.commands[0]).toBe("EHLO localhost")
  })

  it("transmits a message with leading dots unchanged", async () => {
    const server = new FakeServer()
    const message = "Subject: dots\r\n\r\n.hidden\r\n..two\r\nend"
    await smtpSend(server.connect, settings({ security: "none", user: null, password: null }), envelope, { ...options, message })
    // The server sees the stuffed lines; removing one dot per line gives the original back.
    expect(server.messages[0].replace(/^\./gm, "")).toBe(`${message}\r\n`)
  })
})

describe("dot stuffing", () => {
  it("doubles leading dots, normalises line ends and terminates the data", () => {
    expect(dotStuff(".a\n.b\r\nc.\r\n")).toBe("..a\r\n..b\r\nc.\r\n.\r\n")
    expect(dotStuff("a")).toBe("a\r\n.\r\n")
    expect(dotStuff("a\r\n.\r\nb")).toBe("a\r\n..\r\nb\r\n.\r\n")
  })
})
