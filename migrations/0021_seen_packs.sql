-- CreateTable
CREATE TABLE "seen_pack" (
    "user_id" TEXT NOT NULL,
    "pack_id" TEXT NOT NULL,
    "item_count" INTEGER NOT NULL,
    "seen_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("user_id", "pack_id"),
    CONSTRAINT "seen_pack_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

