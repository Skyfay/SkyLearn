-- CreateTable
CREATE TABLE "pinned_pack" (
    "user_id" TEXT NOT NULL,
    "pack_id" TEXT NOT NULL,
    "pinned_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("user_id", "pack_id"),
    CONSTRAINT "pinned_pack_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

