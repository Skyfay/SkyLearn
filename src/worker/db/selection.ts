import type { LearnChoices } from "@shared/learning/selection"
import type { PrismaClient } from "./client"

// "Learn today": the packs a learner has started (any stored session) and their own choices.

export interface LearnSelection {
  /** Packs with at least one stored session. */
  started: string[]
  /** When the last session of each started pack finished (ms). */
  last: Record<string, number>
  choices: LearnChoices
}

export async function loadLearnSelection(prisma: PrismaClient, userId: string): Promise<LearnSelection> {
  const [sessions, rows] = await Promise.all([
    prisma.studySession.groupBy({ by: ["packId"], where: { userId }, _max: { finishedAt: true } }),
    prisma.learnChoice.findMany({ where: { userId }, select: { packId: true, included: true } }),
  ])
  return {
    started: sessions.map((row) => row.packId),
    last: Object.fromEntries(sessions.map((row) => [row.packId, row._max.finishedAt?.getTime() ?? 0])),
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

// Pinned packs: what the sidebar lists, in the order they were pinned.

/** Most packs one account can pin; the sidebar stays short and the table small. */
export const MAX_PINS = 50

export async function loadPins(prisma: PrismaClient, userId: string): Promise<string[]> {
  const rows = await prisma.pinnedPack.findMany({ where: { userId }, select: { packId: true }, orderBy: { pinnedAt: "asc" } })
  return rows.map((row) => row.packId)
}

/** Pins or unpins a pack; false when the account already has MAX_PINS pins. */
export async function setPin(prisma: PrismaClient, userId: string, packId: string, pinned: boolean): Promise<boolean> {
  if (!pinned) {
    await prisma.pinnedPack.deleteMany({ where: { userId, packId } })
    return true
  }
  if ((await prisma.pinnedPack.count({ where: { userId } })) >= MAX_PINS) {
    return !!(await prisma.pinnedPack.findUnique({ where: { userId_packId: { userId, packId } }, select: { packId: true } }))
  }
  await prisma.pinnedPack.upsert({ where: { userId_packId: { userId, packId } }, create: { userId, packId }, update: {} })
  return true
}
