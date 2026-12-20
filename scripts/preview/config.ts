// The Worker config of a pull request preview, made from the build of the test instance
// (CLOUDFLARE_ENV=dev pnpm build writes dist/skylearn/wrangler.json, which `wrangler deploy` and
// `wrangler d1` read through .wrangler/deploy/config.json). See docs/developer-guide/previews.md.

export interface PreviewTarget {
  /** Pull request number. */
  number: number
  /**
   * The domain the previews live under (pr-<number>.<domain>, a Workers Custom Domain), or null
   * for the account's workers.dev subdomain (skylearn-pr-<number>.<account>.workers.dev).
   */
  domain: string | null
}

/** The flag that enables the test sign-in (src/worker/preview/flag.ts). */
export const PREVIEW_LOGIN_VAR = "PREVIEW_TEST_LOGIN"

/** Own counters for the per-IP limits, apart from production and the test instance. */
const RATELIMIT_NAMESPACES: Record<string, string> = { API_LIMITER: "3001", AUTH_LIMITER: "3002" }

export function previewNames(target: PreviewTarget) {
  if (!Number.isSafeInteger(target.number) || target.number <= 0) throw new Error(`Invalid pull request number: ${target.number}`)
  if (target.domain !== null && !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(target.domain)) {
    throw new Error(`Invalid preview domain: ${target.domain}`)
  }
  return {
    worker: `skylearn-pr-${target.number}`,
    database: `skylearn-pr-${target.number}`,
    /** The custom domain, or null on workers.dev. */
    customDomain: target.domain === null ? null : `pr-${target.number}.${target.domain}`,
  }
}

type Config = Record<string, unknown> & { vars?: Record<string, unknown> }

/** The built config with the preview's name, address (its origin), database and settings. */
export function previewConfig(built: Config, target: PreviewTarget, databaseId: string, origin: string): Config {
  const names = previewNames(target)
  const databases = built.d1_databases as { binding: string; migrations_dir?: string }[] | undefined
  const ratelimits = built.ratelimits as { name: string }[] | undefined
  return {
    ...built,
    name: names.worker,
    // Reached only at one address, behind Cloudflare Access.
    routes: names.customDomain ? [{ pattern: names.customDomain, custom_domain: true }] : [],
    workers_dev: !names.customDomain,
    preview_urls: false,
    d1_databases: (databases ?? []).map((db) => (db.binding === "DB" ? { ...db, database_name: names.database, database_id: databaseId } : db)),
    ratelimits: (ratelimits ?? []).map((limit) => (RATELIMIT_NAMESPACES[limit.name] ? { ...limit, namespace_id: RATELIMIT_NAMESPACES[limit.name] } : limit)),
    vars: {
      ...built.vars,
      APP_NAME: `${String(built.vars?.APP_NAME || "SkyLearn")} PR ${target.number}`,
      APP_URL: origin,
      SEARCH_INDEXING: "false",
      // Behind Cloudflare Access like the test instance; no sign-in providers (their redirect URIs
      // name fixed addresses) and no push (it needs a key pair per origin).
      TURNSTILE_ENABLED: "false",
      TURNSTILE_SITE_KEY: "",
      OIDC_PROVIDERS: [],
      ADMIN_USER_IDS: "",
      VAPID_PUBLIC_KEY: "",
      [PREVIEW_LOGIN_VAR]: "true",
    },
  }
}
