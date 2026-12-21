import type { PrismaClient } from "./client"

// The packs a learner has been told about ("What's new", seen_pack), with each pack's item count
// at that time. See src/worker/whats-new/.

/** Item count per pack the learner has seen. Empty for an account that was never checked. */
export async function loadSeenPacks(prisma: PrismaClient, userId: string): Promise<Map<string, number>> {
  const rows = await prisma.seenPack.findMany({ where: { userId }, select: { packId: true, itemCount: true } })
  return new Map(rows.map((row) => [row.packId, row.itemCount]))
}

/**
 * Records packs as seen with their current item count. One statement however many packs (D1
 * limits the bound parameters of a statement to 100), and concurrent calls cannot clash.
 * `onlyMissing` keeps existing rows: the first check of an account records what it starts with
 * and must not overwrite what another device recorded meanwhile.
 */
export async function markPacksSeen(prisma: PrismaClient, userId: string, counts: Readonly<Record<string, number>>, onlyMissing = false): Promise<void> {
  if (Object.keys(counts).length === 0) return
  const json = JSON.stringify(counts)
  if (onlyMissing) {
    await prisma.$executeRaw`
      INSERT OR IGNORE INTO "seen_pack" ("user_id", "pack_id", "item_count")
      SELECT ${userId}, "p"."key", "p"."value" FROM json_each(${json}) AS "p"`
    return
  }
  await prisma.$executeRaw`
    INSERT INTO "seen_pack" ("user_id", "pack_id", "item_count")
    SELECT ${userId}, "p"."key", "p"."value" FROM json_each(${json}) AS "p" WHERE true
    ON CONFLICT ("user_id", "pack_id") DO UPDATE SET "item_count" = excluded."item_count", "seen_at" = CURRENT_TIMESTAMP`
}
