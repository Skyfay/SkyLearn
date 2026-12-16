import { PrismaD1 } from "@prisma/adapter-d1"
import { PrismaClient } from "./generated/client"

// One client per request: D1 is a binding of the request's env, not a global connection.
// The caller disconnects with ctx.waitUntil(prisma.$disconnect()) once the response is sent.
// All database access lives under src/worker/db (see CLAUDE.md).
export function createPrisma(env: Env): PrismaClient {
  return new PrismaClient({ adapter: new PrismaD1(env.DB) })
}

export type { PrismaClient }
