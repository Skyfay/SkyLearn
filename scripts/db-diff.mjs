// Writes the next D1 migration: the SQL that takes the database from all migrations so far to
// prisma/schema.prisma. Usage: pnpm db:diff <name>  →  migrations/000N_<name>.sql
//
// Prisma diffs against a database, so the existing migrations are first replayed into a scratch
// SQLite file (prisma/dev.db, the datasource of prisma.config.ts). D1 itself is never touched.
import { execFileSync } from "node:child_process"
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { DatabaseSync } from "node:sqlite"

const name = process.argv[2]
if (!name || !/^[a-z0-9_]+$/.test(name)) {
  console.error("Usage: pnpm db:diff <name>   (lower case, digits and _ only)")
  process.exit(1)
}

const files = readdirSync("migrations").filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort()
const scratch = "prisma/dev.db"
rmSync(scratch, { force: true })
const db = new DatabaseSync(scratch)
for (const f of files) db.exec(readFileSync(`migrations/${f}`, "utf8"))
db.close()

const sql = execFileSync(
  "prisma",
  ["migrate", "diff", "--from-config-datasource", "--to-schema", "prisma/schema.prisma", "--script"],
  { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"] },
)
rmSync(scratch, { force: true })

if (!/\b(CREATE|ALTER|DROP|INSERT)\b/.test(sql)) {
  console.log("Schema and migrations already match, nothing written.")
  process.exit(0)
}
const next = String(files.length + 1).padStart(4, "0")
const out = `migrations/${next}_${name}.sql`
writeFileSync(out, sql)
console.log(`Wrote ${out}. Review it, then: pnpm db:migrate:local`)
