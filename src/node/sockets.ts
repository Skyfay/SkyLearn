// `connect()` of `cloudflare:sockets` on node:net and node:tls, for the Node server: the Node build
// resolves that import here (vite.server.config.ts), so the SMTP provider runs unchanged. Covers
// what src/worker/mail/smtp-client.ts uses: readable, writable, startTls() and close(). Unlike
// Workers, any port works, 25 included.

import net from "node:net"
import tls from "node:tls"

export interface SocketAddress {
  hostname: string
  port: number
}

export interface SocketOptions {
  secureTransport?: "off" | "on" | "starttls"
  allowHalfOpen?: boolean
}

const TIMEOUT_MS = 30_000

class NodeSocket {
  readonly readable: ReadableStream<Uint8Array>
  readonly writable: WritableStream<Uint8Array>
  readonly opened: Promise<void>
  readonly closed: Promise<void>
  private upgraded = false

  constructor(
    private readonly raw: net.Socket,
    private readonly hostname: string,
  ) {
    raw.setTimeout(TIMEOUT_MS, () => raw.destroy(new Error("The connection timed out")))
    this.opened = new Promise((resolve, reject) => {
      raw.once(raw instanceof tls.TLSSocket ? "secureConnect" : "connect", () => resolve())
      raw.once("error", reject)
    })
    this.opened.catch(() => undefined)
    this.closed = new Promise((resolve) => raw.once("close", () => resolve()))

    // Own streams rather than Readable.toWeb: cancelling those would destroy the socket, which
    // STARTTLS still needs underneath the TLS layer.
    let onData: ((chunk: Buffer) => void) | null = null
    let onEnd: (() => void) | null = null
    let onError: ((error: Error) => void) | null = null
    this.readable = new ReadableStream<Uint8Array>({
      start: (controller) => {
        onData = (chunk) => {
          if (this.upgraded) return
          controller.enqueue(new Uint8Array(chunk))
        }
        onEnd = () => {
          if (!this.upgraded) controller.close()
        }
        onError = (error) => {
          if (!this.upgraded) controller.error(error)
        }
        raw.on("data", onData)
        raw.on("end", onEnd)
        raw.on("error", onError)
      },
      cancel: () => {
        if (onData) raw.off("data", onData)
        if (onEnd) raw.off("end", onEnd)
        if (onError) raw.off("error", onError)
      },
    })
    this.writable = new WritableStream<Uint8Array>({
      write: (chunk) =>
        new Promise<void>((resolve, reject) => {
          raw.write(chunk, (error) => (error ? reject(error) : resolve()))
        }),
    })
    this.detach = () => {
      if (onData) raw.off("data", onData)
      if (onEnd) raw.off("end", onEnd)
      if (onError) raw.off("error", onError)
    }
  }

  private readonly detach: () => void

  startTls(): NodeSocket {
    this.upgraded = true
    this.detach()
    const secure = tls.connect({ socket: this.raw, servername: this.hostname })
    return new NodeSocket(secure, this.hostname)
  }

  async close(): Promise<void> {
    this.raw.end()
    this.raw.destroy()
  }
}

export function connect(address: SocketAddress | string, options: SocketOptions = {}): NodeSocket {
  const { hostname, port } = typeof address === "string" ? parseAddress(address) : address
  const raw =
    options.secureTransport === "on"
      ? tls.connect({ host: hostname, port, servername: hostname })
      : net.connect({ host: hostname, port, allowHalfOpen: options.allowHalfOpen ?? false })
  return new NodeSocket(raw, hostname)
}

function parseAddress(address: string): SocketAddress {
  const separator = address.lastIndexOf(":")
  return { hostname: address.slice(0, separator), port: Number(address.slice(separator + 1)) }
}
