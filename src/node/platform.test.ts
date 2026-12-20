import { mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { parseHeaders, StaticAssets, withoutHttpsOnly } from "./assets"
import { clientIp, compress, cronIntervalMinutes, readBoundedBody, readServerConfig } from "./platform"
import { MemoryRateLimiter } from "./rate-limit"

const secret = "x".repeat(32)

describe("readServerConfig", () => {
  it("passes the environment to the app, empty where unset", () => {
    const config = readServerConfig({ APP_URL: "https://learn.example", BETTER_AUTH_SECRET: secret, MAIL_PROVIDER: "smtp", PORT: "8080" }, "/app/server", [
      "ADMIN_USER_IDS",
      "APP_NAME",
    ])
    expect(config.errors).toEqual([])
    expect(config.port).toBe(8080)
    expect(config.env).toMatchObject({ ADMIN_USER_IDS: "", APP_NAME: "", MAIL_PROVIDER: "smtp" })
    expect(config.env).not.toHaveProperty("PORT")
    expect(config.staticDir).toBe(path.resolve("/app/client"))
  })

  it("never passes on the test sign-in of pull request previews", () => {
    const config = readServerConfig({ APP_URL: "https://learn.example", BETTER_AUTH_SECRET: secret, PREVIEW_TEST_LOGIN: "true" }, "/app/server", [])
    expect(config.env).not.toHaveProperty("PREVIEW_TEST_LOGIN")
  })

  it("asks for APP_URL and a long secret, and refuses Cloudflare's mail", () => {
    const config = readServerConfig({ BETTER_AUTH_SECRET: "short", MAIL_PROVIDER: "cloudflare" }, "/app/server", [])
    expect(config.errors).toHaveLength(3)
  })

  it("sends no mail without MAIL_PROVIDER", () => {
    const config = readServerConfig({ APP_URL: "http://localhost:3000", BETTER_AUTH_SECRET: secret }, "/app/server", [])
    expect(config.env.MAIL_PROVIDER).toBe("none")
    expect(config.warnings).toHaveLength(1)
  })
})

describe("clientIp", () => {
  const request = new Request("http://x/", { headers: { "x-forwarded-for": "203.0.113.9, 198.51.100.7" } })
  it("uses the socket unless a proxy header is trusted", () => {
    expect(clientIp(request, "10.0.0.1", null)).toBe("10.0.0.1")
    expect(clientIp(request, "10.0.0.1", "x-forwarded-for")).toBe("198.51.100.7")
    expect(clientIp(new Request("http://x/"), "10.0.0.1", "x-forwarded-for")).toBe("10.0.0.1")
  })
})

describe("cronIntervalMinutes", () => {
  it("reads every-N-minutes crons only", () => {
    expect(cronIntervalMinutes("*/15 * * * *")).toBe(15)
    expect(() => cronIntervalMinutes("0 3 * * *")).toThrow()
    expect(() => cronIntervalMinutes("*/7 * * * *")).toThrow()
  })
})

describe("MemoryRateLimiter", () => {
  it("counts per key in fixed windows", async () => {
    let now = 0
    const limiter = new MemoryRateLimiter({ limit: 2, period: 60 }, () => now)
    expect((await limiter.limit({ key: "a" })).success).toBe(true)
    expect((await limiter.limit({ key: "a" })).success).toBe(true)
    expect((await limiter.limit({ key: "a" })).success).toBe(false)
    expect((await limiter.limit({ key: "b" })).success).toBe(true)
    now = 60_000
    expect((await limiter.limit({ key: "a" })).success).toBe(true)
  })
})

describe("withoutHttpsOnly", () => {
  it("drops HSTS and upgrade-insecure-requests for plain http instances", () => {
    const rules = parseHeaders(
      "/*\n  Content-Security-Policy: default-src 'self'; upgrade-insecure-requests\n  Strict-Transport-Security: max-age=1\n  X-Frame-Options: DENY\n",
    )
    expect(withoutHttpsOnly(rules)).toEqual([
      { pattern: "/*", headers: [["Content-Security-Policy", "default-src 'self'"], ["X-Frame-Options", "DENY"]] },
    ])
  })
})

describe("StaticAssets", () => {
  const root = mkdtempSync(path.join(tmpdir(), "skylearn-assets-"))
  writeFileSync(path.join(root, "app.js"), "console.log(1)")
  writeFileSync(path.join(root, "_headers"), "# comment\n/*\n  X-Frame-Options: DENY\n/app.js\n  Cache-Control: no-cache\n")
  writeFileSync(path.join(root, ".env"), "SECRET=1")
  writeFileSync(path.join(root, "_app-1.js"), "chunk")
  const assets = new StaticAssets(root)

  it("serves files with the _headers rules and an ETag", async () => {
    const response = await assets.fetch("http://x/app.js")
    expect(response.status).toBe(200)
    expect(await response.text()).toBe("console.log(1)")
    expect(response.headers.get("Content-Type")).toContain("text/javascript")
    expect(response.headers.get("X-Frame-Options")).toBe("DENY")
    expect(response.headers.get("Cache-Control")).toBe("no-cache")
    const again = await assets.fetch(new Request("http://x/app.js", { headers: { "If-None-Match": response.headers.get("ETag")! } }))
    expect(again.status).toBe(304)
  })

  it("serves chunks whose names start with an underscore", async () => {
    expect((await assets.fetch("http://x/_app-1.js")).status).toBe(200)
  })

  it("answers 404 for missing, hidden and outside files", async () => {
    for (const p of ["/missing.js", "/_headers", "/.env", "/../etc/passwd", "/%2e%2e/etc/passwd"]) {
      expect((await assets.fetch(`http://x${p}`)).status, p).toBe(404)
    }
  })

  it("parses _headers", () => {
    expect(parseHeaders("/a/*\n  A: 1\n  B: x: y\n")).toEqual([{ pattern: "/a/*", headers: [["A", "1"], ["B", "x: y"]] }])
  })
})

describe("compress", () => {
  it("gzips text the client accepts", async () => {
    const body = "a".repeat(5000)
    const request = new Request("http://x/", { headers: { "Accept-Encoding": "gzip, br" } })
    const response = compress(request, new Response(body, { headers: { "Content-Type": "application/json" } }))
    expect(response.headers.get("Content-Encoding")).toBe("gzip")
    const plain = await new Response(response.body!.pipeThrough(new DecompressionStream("gzip"))).text()
    expect(plain).toBe(body)
    expect(compress(new Request("http://x/"), new Response(body, { headers: { "Content-Type": "application/json" } })).headers.get("Content-Encoding")).toBeNull()
    expect(compress(request, new Response("x".repeat(5000), { headers: { "Content-Type": "image/png" } })).headers.get("Content-Encoding")).toBeNull()
  })
})

describe("readBoundedBody", () => {
  const post = (body: BodyInit, headers: Record<string, string> = {}) => new Request("http://localhost/api/x", { method: "POST", body, headers, duplex: "half" } as RequestInit)
  const stream = (chunks: number, size: number) =>
    new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < chunks; i++) controller.enqueue(new Uint8Array(size))
        controller.close()
      },
    })

  it("returns bodies up to the limit", async () => {
    expect(await readBoundedBody(post("hello"), 5)).toEqual(new TextEncoder().encode("hello"))
    expect((await readBoundedBody(post(stream(4, 256)), 1024))?.byteLength).toBe(1024)
  })

  it("refuses a larger body by its length or while reading it", async () => {
    expect(await readBoundedBody(post("x", { "content-length": "2048" }), 1024)).toBeNull()
    expect(await readBoundedBody(post(stream(5, 256)), 1024)).toBeNull()
  })
})
