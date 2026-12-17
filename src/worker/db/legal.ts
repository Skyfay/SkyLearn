import { ALL_LOCALES, LEGAL_KINDS, type LegalKind, type LegalLink, type LegalPage } from "@shared/legal"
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

/** A page in the wanted language, else the text for every language, else English, else any it has. */
export async function findLegalPage(prisma: PrismaClient, kind: LegalKind, locale: string): Promise<LegalPage | null> {
  const rows = await prisma.instancePage.findMany({ where: { kind } })
  const row = rows.find((r) => r.locale === locale) ?? rows.find((r) => r.locale === ALL_LOCALES) ?? rows.find((r) => r.locale === "en") ?? rows[0]
  return row ? { kind, locale: row.locale, body: row.body, updatedAt: row.updatedAt.toISOString() } : null
}

/** Every page in every language, for the admin editor. */
export async function allLegalPages(prisma: PrismaClient): Promise<LegalPage[]> {
  const rows = await prisma.instancePage.findMany({ orderBy: [{ kind: "asc" }, { locale: "asc" }] })
  return rows.map((row) => ({ kind: row.kind as LegalKind, locale: row.locale, body: row.body, updatedAt: row.updatedAt.toISOString() }))
}

/** The links admins set instead of a text, by page. */
export async function legalLinks(prisma: PrismaClient): Promise<LegalLink[]> {
  const rows = await prisma.instanceLegalLink.findMany({ orderBy: { kind: "asc" } })
  return rows.flatMap((row) => (LEGAL_KINDS.includes(row.kind as LegalKind) ? [{ kind: row.kind as LegalKind, url: row.url, updatedAt: row.updatedAt.toISOString() }] : []))
}

/** Points a page to a URL elsewhere; null removes the link, so the page's own text shows again. */
export async function saveLegalLink(db: D1Database, actorUserId: string, kind: LegalKind, url: string | null): Promise<void> {
  const now = new Date().toISOString()
  const write = url
    ? db
        .prepare(
          'INSERT INTO "instance_legal_link" ("kind", "url", "updated_at", "updated_by") VALUES (?, ?, ?, ?) ' +
            'ON CONFLICT ("kind") DO UPDATE SET "url" = excluded."url", "updated_at" = excluded."updated_at", "updated_by" = excluded."updated_by"',
        )
        .bind(kind, url, now, actorUserId)
    : db.prepare('DELETE FROM "instance_legal_link" WHERE "kind" = ?').bind(kind)
  const audit = db
    .prepare('INSERT INTO "admin_audit_log" ("id", "actor_user_id", "action", "target_user_id", "detail", "created_at") VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), actorUserId, "edit_page", null, JSON.stringify({ kind, link: url ?? null, removed: !url }), now)
  await db.batch([write, audit])
}

/** Saves one page in one language (or ALL_LOCALES); an empty text removes it. */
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
