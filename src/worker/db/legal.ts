import { LEGAL_KINDS, type LegalKind, type LegalPage } from "@shared/legal"
import type { PrismaClient } from "./client"

// The instance's own legal pages (privacy policy, imprint). Saving writes the admin audit log in the
// same D1 batch.

/** Which languages each page has. */
export async function legalLocales(prisma: PrismaClient): Promise<Record<LegalKind, string[]>> {
  const rows = await prisma.instancePage.findMany({ select: { kind: true, locale: true }, orderBy: { locale: "asc" } })
  const result = Object.fromEntries(LEGAL_KINDS.map((kind) => [kind, [] as string[]])) as Record<LegalKind, string[]>
  for (const row of rows) if (row.kind in result) result[row.kind as LegalKind].push(row.locale)
  return result
}

/** A page in the wanted language, else English, else any language it has. */
export async function findLegalPage(prisma: PrismaClient, kind: LegalKind, locale: string): Promise<LegalPage | null> {
  const rows = await prisma.instancePage.findMany({ where: { kind } })
  const row = rows.find((r) => r.locale === locale) ?? rows.find((r) => r.locale === "en") ?? rows[0]
  return row ? { kind, locale: row.locale, body: row.body, updatedAt: row.updatedAt.toISOString() } : null
}

/** Every page in every language, for the admin editor. */
export async function allLegalPages(prisma: PrismaClient): Promise<LegalPage[]> {
  const rows = await prisma.instancePage.findMany({ orderBy: [{ kind: "asc" }, { locale: "asc" }] })
  return rows.map((row) => ({ kind: row.kind as LegalKind, locale: row.locale, body: row.body, updatedAt: row.updatedAt.toISOString() }))
}

/** Saves one page in one language; an empty text removes it. */
export async function saveLegalPage(db: D1Database, actorUserId: string, kind: LegalKind, locale: string, body: string): Promise<void> {
  const now = new Date().toISOString()
  const write = body
    ? db
        .prepare(
          'INSERT INTO "instance_page" ("kind", "locale", "body", "updated_at", "updated_by") VALUES (?, ?, ?, ?, ?) ' +
            'ON CONFLICT ("kind", "locale") DO UPDATE SET "body" = excluded."body", "updated_at" = excluded."updated_at", "updated_by" = excluded."updated_by"',
        )
        .bind(kind, locale, body, now, actorUserId)
    : db.prepare('DELETE FROM "instance_page" WHERE "kind" = ? AND "locale" = ?').bind(kind, locale)
  const audit = db
    .prepare('INSERT INTO "admin_audit_log" ("id", "actor_user_id", "action", "target_user_id", "detail", "created_at") VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), actorUserId, "edit_page", null, JSON.stringify({ kind, locale, removed: !body }), now)
  await db.batch([write, audit])
}
