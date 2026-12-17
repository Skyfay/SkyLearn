-- CreateTable
CREATE TABLE "public_profile" (
    "user_id" TEXT NOT NULL PRIMARY KEY,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "indexable" BOOLEAN NOT NULL DEFAULT false,
    "sections" TEXT NOT NULL DEFAULT '{}',
    "hint_snoozed_at" DATETIME,
    "hint_dismissed" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "public_profile_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "public_profile_enabled_indexable_idx" ON "public_profile"("enabled", "indexable");

