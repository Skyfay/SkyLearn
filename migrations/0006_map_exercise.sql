-- AlterTable
ALTER TABLE "review" ADD COLUMN "attempt" INTEGER;

-- CreateTable
CREATE TABLE "personal_best" (
    "user_id" TEXT NOT NULL,
    "pack_id" TEXT NOT NULL,
    "exercise_id" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "difficulty" TEXT NOT NULL,
    "filter_hash" TEXT NOT NULL DEFAULT '',
    "score_percent" REAL NOT NULL,
    "time_ms" INTEGER NOT NULL,
    "session_id" TEXT NOT NULL,
    "achieved_at" DATETIME NOT NULL,

    PRIMARY KEY ("user_id", "pack_id", "exercise_id", "format", "difficulty", "filter_hash"),
    CONSTRAINT "personal_best_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- AlterTable
-- (Written by hand: prisma migrate diff rebuilds the table for this, which on D1 would drop the
-- table that review points at. Adding the columns gives the same schema.)
ALTER TABLE "study_session" ADD COLUMN "difficulty" TEXT;
ALTER TABLE "study_session" ADD COLUMN "format" TEXT;
ALTER TABLE "study_session" ADD COLUMN "score_percent" REAL;
ALTER TABLE "study_session" ADD COLUMN "complete" BOOLEAN NOT NULL DEFAULT false;
