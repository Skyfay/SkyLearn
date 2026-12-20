import type { PrismaClient } from "./client"

// The test account of a pull request preview (src/worker/preview/). Only reached while
// PREVIEW_TEST_LOGIN is "true".

export const PREVIEW_USER = { email: "tester@preview.invalid", username: "tester", name: "Tester" } as const

/**
 * The preview's test account, created on first use: a finished admin account whose only sign-in
 * method is a stand-in passkey that no authenticator holds, so the account is complete (no setup
 * screens, admin pages allowed) but nobody can sign in to it except through the preview button.
 * `created` is true for the request that made it (that one adds the sample progress).
 */
export async function ensurePreviewUser(prisma: PrismaClient): Promise<{ id: string; created: boolean } | null> {
  const existing = await prisma.user.findUnique({ where: { email: PREVIEW_USER.email }, select: { id: true } })
  if (existing) return { id: existing.id, created: false }
  const id = crypto.randomUUID()
  const now = new Date()
  try {
    await prisma.user.create({
      data: {
        id,
        email: PREVIEW_USER.email,
        emailVerified: true,
        name: PREVIEW_USER.name,
        username: PREVIEW_USER.username,
        usernameChangedAt: now,
        onboardingCompleted: true,
        lastLoginAt: now,
        role: "admin",
        passkeys: {
          create: {
            id: crypto.randomUUID(),
            name: "Preview stand-in",
            publicKey: "preview",
            credentialID: `preview-${crypto.randomUUID()}`,
            counter: 0,
            deviceType: "singleDevice",
            backedUp: false,
          },
        },
      },
    })
    return { id, created: true }
  } catch {
    // Two clicks at the same moment: the other request created it.
    const raced = await prisma.user.findUnique({ where: { email: PREVIEW_USER.email }, select: { id: true } })
    return raced ? { id: raced.id, created: false } : null
  }
}
