import { defineConfig } from "prisma/config"

// The Worker reaches D1 through its binding, never through a URL. The CLI still wants a datasource to
// start its schema engine, so it gets a local SQLite file that nothing reads: migrations are diffed
// schema to schema (scripts/db-diff.mjs) and applied with Wrangler.
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "migrations" },
  datasource: { url: "file:./prisma/dev.db" },
})
