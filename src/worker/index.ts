import { app } from "./app"
import { deleteExpiredAuthRows, deleteUnfinishedAccounts } from "./db/accounts"
import { createPrisma } from "./db/client"
import { deleteOldNotices } from "./db/notifications"
import { deleteStaleThrottles } from "./db/throttle"
import { LOGO_PATH, serveLogo, serveManifest, servePage } from "./html"
import { runReminders } from "./notifications/reminders"

// One Worker serves everything: the SPA and content as static assets (wrangler.jsonc → assets),
// the API under /api/*, and the pages and manifest with the instance's settings (html.ts). The cron runs every 15 minutes: the daily reminders each time, the
// clean-up of auth data and old notices once an hour.
export default {
  fetch(request, env, ctx) {
    const { pathname } = new URL(request.url)
    if (pathname === "/api" || pathname.startsWith("/api/")) return app.fetch(request, env, ctx)
    if (pathname === "/manifest.webmanifest") return serveManifest(env)
    if (pathname === LOGO_PATH) return serveLogo(env)
    return servePage(request, env)
  },

  async scheduled(controller, env, ctx) {
    const prisma = createPrisma(env)
    try {
      const now = new Date(controller.scheduledTime)
      const reminders = await runReminders(env, prisma, now)
      if (reminders.sent) console.log("Reminders", reminders)
      if (now.getUTCMinutes() < 15) {
        const unfinished = await deleteUnfinishedAccounts(prisma, new Date(now.getTime() - 24 * 3_600_000), now)
        const expired = await deleteExpiredAuthRows(prisma, now)
        const throttles = await deleteStaleThrottles(prisma)
        const notices = await deleteOldNotices(prisma, now)
        console.log("Clean-up", { unfinished, ...expired, throttles, notices })
      }
    } finally {
      ctx.waitUntil(prisma.$disconnect())
    }
  },
} satisfies ExportedHandler<Env>
