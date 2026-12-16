import { app } from "./app"
import { deleteExpiredAuthRows, deleteUnfinishedAccounts } from "./db/accounts"
import { createPrisma } from "./db/client"
import { deleteStaleThrottles } from "./db/throttle"

// One Worker serves everything: the SPA and content as static assets (wrangler.jsonc → assets)
// and the API under /api/*. The hourly cron cleans up auth data.
export default {
  fetch: app.fetch,

  async scheduled(_controller, env, ctx) {
    const prisma = createPrisma(env)
    try {
      const now = new Date()
      const unfinished = await deleteUnfinishedAccounts(prisma, new Date(now.getTime() - 24 * 3_600_000), now)
      const expired = await deleteExpiredAuthRows(prisma, now)
      const throttles = await deleteStaleThrottles(prisma)
      console.log("Auth clean-up", { unfinished, ...expired, throttles })
    } finally {
      ctx.waitUntil(prisma.$disconnect())
    }
  },
} satisfies ExportedHandler<Env>
