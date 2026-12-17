import { app } from "./app"
import { deleteExpiredAuthRows, deleteUnfinishedAccounts } from "./db/accounts"
import { createPrisma } from "./db/client"
import { deleteOldNotices } from "./db/notifications"
import { deleteStaleThrottles } from "./db/throttle"
import { instanceFromEnv, loadContentIndex, LOGO_PATH, serveLogo, serveManifest, servePage } from "./html"
import { seoSettings } from "./seo/pages"
import { robotsTxt, sitemapXml } from "./seo/sitemap"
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
    if (pathname === "/robots.txt") return serveRobots(request, env)
    if (pathname === "/sitemap.xml") return serveSitemap(request, env)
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

function serveRobots(request: Request, env: Env): Response {
  return new Response(robotsTxt(seoSettings(env, request)), { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } })
}

async function serveSitemap(request: Request, env: Env): Promise<Response> {
  const settings = seoSettings(env, request)
  if (!settings.indexing) return new Response("Not found", { status: 404 })
  const xml = await sitemapXml({ env, instance: instanceFromEnv(env), content: await loadContentIndex(request, env) }, settings)
  return new Response(xml, { headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "public, max-age=3600" } })
}
