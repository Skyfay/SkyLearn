import { betterAuth } from "better-auth"
import { prismaAdapter } from "better-auth/adapters/prisma"
import type { PrismaClient } from "./db/client"

// Better Auth, built per request because D1 is only reachable through the request's env.
// Sign-in methods (SkyAuth, passkey, email + password, email OTP, TOTP, admin) are added
// feature by feature; the architecture document describes the target setup.
export function createAuth(env: Env, prisma: PrismaClient) {
  return betterAuth({
    appName: "SkyLearn",
    baseURL: env.APP_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    database: prismaAdapter(prisma, { provider: "sqlite" }),
    advanced: {
      ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] },
    },
  })
}

export type Auth = ReturnType<typeof createAuth>
