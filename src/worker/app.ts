import { Hono } from "hono"
import { createAuth, type Auth } from "./auth"
import { createPrisma, type PrismaClient } from "./db/client"

export type AppEnv = {
  Bindings: Env
  Variables: { prisma: PrismaClient; auth: Auth }
}

export const app = new Hono<AppEnv>().basePath("/api")

// Per-request Prisma client and Better Auth instance, disconnected after the response.
app.use("*", async (c, next) => {
  const prisma = createPrisma(c.env)
  c.set("prisma", prisma)
  c.set("auth", createAuth(c.env, prisma))
  try {
    await next()
  } finally {
    c.executionCtx.waitUntil(prisma.$disconnect())
  }
})

app.on(["GET", "POST"], "/auth/*", (c) => c.var.auth.handler(c.req.raw))

app.get("/health", (c) => c.json({ ok: true }))

app.notFound((c) => c.json({ error: "not_found" }, 404))
