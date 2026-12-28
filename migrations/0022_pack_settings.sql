-- CreateTable
CREATE TABLE "pack_setting" (
    "user_id" TEXT NOT NULL,
    "pack_id" TEXT NOT NULL,
    "answer" TEXT,
    "difficulty" TEXT,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("user_id", "pack_id"),
    CONSTRAINT "pack_setting_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

