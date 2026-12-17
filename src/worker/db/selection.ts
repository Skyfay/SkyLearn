import type { LearnChoices } from "@shared/learning/selection"
import type { PrismaClient } from "./client"

// "Learn today": the packs a learner has started (any stored session) and their own choices.

export interface LearnSelection {
  /** Packs with at least one stored session. */
  started: string[]
  choices: LearnChoices
}

export async function loadLearnSelection(prisma: PrismaClient, userId: string): Promise<LearnSelection> {
  const [sessions, rows] = await Promise.all([
    prisma.studySession.findMany({ where: { userId }, select: { packId: true }, distinct: ["packId"] }),
    prisma.learnChoice.findMany({ where: { userId }, select: { packId: true, included: true } }),
  ])
  return {
    started: sessions.map((row) => row.packId),
    choices: Object.fromEntries(rows.map((row) => [row.packId, row.included])),
  }
}

export async function setLearnChoice(prisma: PrismaClient, userId: string, packId: string, included: boolean): Promise<void> {
  await prisma.learnChoice.upsert({
    where: { userId_packId: { userId, packId } },
    create: { userId, packId, included },
    update: { included },
  })
}
