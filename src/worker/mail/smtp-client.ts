// A small SMTP client (RFC 5321) for one mail per connection: EHLO, STARTTLS or implicit TLS, AUTH
// PLAIN or LOGIN, MAIL FROM, RCPT TO, DATA. The socket is passed in, so the protocol runs in unit
// tests against a scripted server; in the Worker it is a TCP socket of `cloudflare:sockets`
// (providers/smtp.ts).

import type { SmtpSettings } from "./config"
import { buildMime, type Envelope } from "./message"

export interface SmtpSocket {
  readable: ReadableStream<Uint8Array>
  writable: WritableStream<Uint8Array>
  /** Upgrades the connection to TLS after STARTTLS; the old socket must not be used afterwards. */
  startTls(): SmtpSocket
  close(): Promise<void>
}

export type SmtpConnect = (settings: SmtpSettings) => SmtpSocket

export class SmtpError extends Error {
  constructor(
    message: string,
    /** The server's reply code, when the server refused something. */
    readonly replyCode: number | null = null,
  ) {
    super(message)
    this.name = "SmtpError"
  }
}

interface Reply {
  code: number
  lines: string[]
}

const encoder = new TextEncoder()
/** Longest reply the client accepts; a server that sends more is refused (not buffered forever). */
const MAX_REPLY_BYTES = 64 * 1024

class Connection {
  private reader: ReadableStreamDefaultReader<Uint8Array>
  private writer: WritableStreamDefaultWriter<Uint8Array>
  private decoder = new TextDecoder()
  private buffer = ""

  constructor(private socket: SmtpSocket) {
    this.reader = socket.readable.getReader()
    this.writer = socket.writable.getWriter()
  }

  async reply(): Promise<Reply> {
    const lines: string[] = []
    for (;;) {
      const line = await this.line()
      const match = /^(\d{3})([ -]?)(.*)$/.exec(line)
      if (!match) throw new SmtpError(`Unexpected reply from the mail server: ${line.slice(0, 80)}`)
      lines.push(match[3])
      if (match[2] !== "-") return { code: Number(match[1]), lines }
    }
  }

  private async line(): Promise<string> {
    for (;;) {
      const end = this.buffer.indexOf("\n")
      if (end >= 0) {
        const line = this.buffer.slice(0, end).replace(/\r$/, "")
        this.buffer = this.buffer.slice(end + 1)
        return line
      }
      if (this.buffer.length > MAX_REPLY_BYTES) throw new SmtpError("The mail server's reply is too long")
      const { value, done } = await this.reader.read()
      if (done) throw new SmtpError("The mail server closed the connection")
      this.buffer += this.decoder.decode(value, { stream: true })
    }
  }

  async write(data: string): Promise<void> {
    await this.writer.write(encoder.encode(data)).catch(() => {
      throw new SmtpError("The mail server closed the connection")
    })
  }

  async command(line: string, expected: number[], what = line.split(" ")[0]): Promise<Reply> {
    await this.write(`${line}\r\n`)
    return this.expect(expected, what)
  }

  async expect(expected: number[], what: string): Promise<Reply> {
    const reply = await this.reply()
    if (!expected.includes(reply.code)) {
      throw new SmtpError(`The mail server refused ${what}: ${reply.code} ${reply.lines.join(" ").slice(0, 200)}`, reply.code)
    }
    return reply
  }

  /** STARTTLS: hands the socket over to TLS and continues on the new one. */
  upgrade(): void {
    if (this.buffer) throw new SmtpError("The mail server sent data before the TLS handshake")
    this.reader.releaseLock()
    this.writer.releaseLock()
    this.socket = this.socket.startTls()
    this.reader = this.socket.readable.getReader()
    this.writer = this.socket.writable.getWriter()
  }

  async close(): Promise<void> {
    try {
      this.reader.releaseLock()
      this.writer.releaseLock()
    } catch {
      // a read or write still pending (timeout); closing the socket ends it
    }
    await this.socket.close().catch(() => undefined)
  }
}

/** The extensions an EHLO reply announces, upper-case, e.g. STARTTLS, AUTH PLAIN LOGIN, SIZE 1000. */
function extensions(reply: Reply): Set<string> {
  return new Set(reply.lines.slice(1).map((line) => line.trim().toUpperCase()))
}

function authMechanisms(caps: Set<string>): string[] {
  for (const cap of caps) {
    const match = /^AUTH[ =](.*)$/.exec(cap)
    if (match) return match[1].split(/\s+/)
  }
  return []
}

function b64(value: string): string {
  let binary = ""
  for (const byte of encoder.encode(value)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** Lines that start with a dot get a second one (RFC 5321 4.5.2); the message ends with CRLF.CRLF. */
export function dotStuff(message: string): string {
  const normalized = message.replace(/\r?\n/g, "\r\n")
  const stuffed = normalized.replace(/(^|\r\n)\./g, "$1..")
  return `${stuffed}${stuffed.endsWith("\r\n") ? "" : "\r\n"}.\r\n`
}

export interface SmtpSendOptions {
  /** The name this client gives in EHLO, normally the app's host name. */
  clientName: string
  /** The whole exchange must finish within this time. */
  timeoutMs?: number
  /** For tests: a fixed message instead of buildMime(envelope). */
  message?: string
}

/** Sends one mail over a new connection. Throws SmtpError when the server refuses or times out. */
export async function smtpSend(connect: SmtpConnect, settings: SmtpSettings, envelope: Envelope, options: SmtpSendOptions): Promise<void> {
  const conn = new Connection(connect(settings))
  let timer: ReturnType<typeof setTimeout> | null = null
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new SmtpError("The mail server did not answer in time")), options.timeoutMs ?? 20_000)
  })
  try {
    const run = exchange(conn, settings, envelope, options)
    // After a timeout the exchange fails as the socket closes; that failure is already reported.
    run.catch(() => undefined)
    await Promise.race([run, timeout])
  } finally {
    if (timer !== null) clearTimeout(timer)
    await conn.close()
  }
}

async function exchange(conn: Connection, settings: SmtpSettings, envelope: Envelope, options: SmtpSendOptions): Promise<void> {
  const clientName = /^[a-z0-9.-]+$/i.test(options.clientName) ? options.clientName : "localhost"
  await conn.expect([220], "the connection")
  let caps = extensions(await conn.command(`EHLO ${clientName}`, [250]))

  if (settings.security === "starttls") {
    if (!caps.has("STARTTLS")) throw new SmtpError("The mail server does not offer STARTTLS, set SMTP_SECURITY to tls or check SMTP_PORT")
    await conn.command("STARTTLS", [220])
    conn.upgrade()
    caps = extensions(await conn.command(`EHLO ${clientName}`, [250]))
  }

  if (settings.user && settings.password) {
    const mechanisms = authMechanisms(caps)
    if (mechanisms.includes("PLAIN")) {
      await conn.command(`AUTH PLAIN ${b64(`\0${settings.user}\0${settings.password}`)}`, [235], "the sign-in (AUTH PLAIN)")
    } else if (mechanisms.includes("LOGIN")) {
      await conn.command("AUTH LOGIN", [334], "the sign-in (AUTH LOGIN)")
      await conn.command(b64(settings.user), [334], "the user name")
      await conn.command(b64(settings.password), [235], "the sign-in (AUTH LOGIN)")
    } else {
      throw new SmtpError("The mail server offers neither AUTH PLAIN nor AUTH LOGIN")
    }
  }

  await conn.command(`MAIL FROM:<${envelope.from.email}>`, [250], "the sender")
  await conn.command(`RCPT TO:<${envelope.to}>`, [250, 251], "the recipient")
  await conn.command("DATA", [354])
  await conn.write(dotStuff(options.message ?? buildMime(envelope)))
  await conn.expect([250], "the message")
  // The mail is accepted; a server that drops the connection on QUIT changes nothing.
  await conn.command("QUIT", [221]).catch(() => undefined)
}
