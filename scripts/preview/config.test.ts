import { readFileSync } from "node:fs"
import path from "node:path"
import { describe, expect, it } from "vitest"
import { PREVIEW_LOGIN_VAR as WORKER_FLAG } from "../../src/worker/preview/flag"
import { PREVIEW_LOGIN_VAR, previewConfig, previewNames } from "./config.ts"

const built = {
  name: "skylearn-dev",
  routes: [{ pattern: "dev.example.com", custom_domain: true }],
  d1_databases: [{ binding: "DB", database_name: "skylearn-preview", database_id: "dev-id", migrations_dir: "../../migrations" }],
  ratelimits: [{ name: "API_LIMITER", namespace_id: "2001", simple: { limit: 120, period: 60 } }],
  vars: { APP_NAME: "SkyLearn", APP_URL: "https://dev.example.com", TURNSTILE_ENABLED: "true", MAIL_PROVIDER: "cloudflare" },
}

describe("preview config", () => {
  it("gives the preview its own name, address, database and limits", () => {
    const config = previewConfig(built, { number: 142, domain: "dev.example.com" }, "pr-id", "https://pr-142.dev.example.com")
    expect(config.name).toBe("skylearn-pr-142")
    expect(config.routes).toEqual([{ pattern: "pr-142.dev.example.com", custom_domain: true }])
    expect(config.workers_dev).toBe(false)
    expect(config.d1_databases).toEqual([{ binding: "DB", database_name: "skylearn-pr-142", database_id: "pr-id", migrations_dir: "../../migrations" }])
    expect(config.ratelimits).toEqual([{ name: "API_LIMITER", namespace_id: "3001", simple: { limit: 120, period: 60 } }])
    expect(config.vars).toMatchObject({
      APP_NAME: "SkyLearn PR 142",
      APP_URL: "https://pr-142.dev.example.com",
      TURNSTILE_ENABLED: "false",
      MAIL_PROVIDER: "cloudflare",
      PREVIEW_TEST_LOGIN: "true",
    })
  })

  it("runs on workers.dev without a domain", () => {
    const config = previewConfig(built, { number: 7, domain: null }, "pr-id", "https://skylearn-pr-7.team.workers.dev")
    expect(config.routes).toEqual([])
    expect(config.workers_dev).toBe(true)
    expect(config.vars).toMatchObject({ APP_URL: "https://skylearn-pr-7.team.workers.dev" })
  })

  it("uses the flag the Worker reads", () => {
    expect(PREVIEW_LOGIN_VAR).toBe(WORKER_FLAG)
  })

  it("is the only place that sets the flag: wrangler.jsonc never does, so production and the test instance cannot have it", () => {
    expect(readFileSync(path.resolve(import.meta.dirname, "../../wrangler.jsonc"), "utf8")).not.toContain(PREVIEW_LOGIN_VAR)
  })

  it("refuses odd input", () => {
    expect(() => previewNames({ number: 0, domain: "dev.example.com" })).toThrow()
    expect(() => previewNames({ number: 1, domain: "dev.example.com/x" })).toThrow()
    expect(() => previewNames({ number: 1, domain: "example" })).toThrow()
  })
})
