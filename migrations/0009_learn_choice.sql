-- CreateTable
CREATE TABLE "learn_choice" (
    "user_id" TEXT NOT NULL,
    "pack_id" TEXT NOT NULL,
    "included" BOOLEAN NOT NULL,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("user_id", "pack_id"),
    CONSTRAINT "learn_choice_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

