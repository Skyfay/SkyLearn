import type { BetterAuthPlugin } from "better-auth"
import { APIError, createAuthEndpoint } from "better-auth/api"
import { setSessionCookie } from "better-auth/cookies"
import { loadScheduler } from "@shared/learning/fsrs"
import type { PrismaClient } from "../db/client"
import { saveSession } from "../db/learning"
import { ensurePreviewUser } from "../db/preview"
import { sampleSessions } from "./sample-progress"

//   POST /preview/sign-in   pull request previews only: sign in as the test account (flag.ts)
//
// auth.ts registers this plugin only while PREVIEW_TEST_LOGIN is "true", and the endpoint policy
// (auth/policy.ts) refuses the path otherwise as well.

export function previewLogin(deps: { prisma: PrismaClient; db: D1Database }) {
  return {
    id: "skylearn-preview-login",
    endpoints: {
      previewSignIn: createAuthEndpoint("/preview/sign-in", { method: "POST" }, async (ctx) => {
        const account = await ensurePreviewUser(deps.prisma)
        if (!account) throw APIError.from("INTERNAL_SERVER_ERROR", { message: "Could not create the test account", code: "PREVIEW_FAILED" })
        if (account.created) {
          // Loaded here, not at the top: auth.ts imports this file, and the content index exists
          // only in Vite builds (unit tests import auth.ts without it).
          const { default: contentIndex } = await import("virtual:skylearn/content-index")
          const scheduler = await loadScheduler()
          for (const sample of sampleSessions(contentIndex, Date.now())) {
            await saveSession(deps.db, deps.prisma, scheduler, account.id, sample.datasetId, sample.upload, sample.items, sample.trialSize)
          }
        }
        const user = await ctx.context.internalAdapter.findUserById(account.id)
        if (!user) throw APIError.from("INTERNAL_SERVER_ERROR", { message: "Could not create the test account", code: "PREVIEW_FAILED" })
        const session = await ctx.context.internalAdapter.createSession(user.id, false)
        if (!session) throw APIError.from("INTERNAL_SERVER_ERROR", { message: "Could not sign in", code: "SESSION_FAILED" })
        await setSessionCookie(ctx, { session, user })
        return ctx.json({ ok: true })
      }),
    },
  } satisfies BetterAuthPlugin
}
