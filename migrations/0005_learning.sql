-- CreateTable
CREATE TABLE "card_state" (
    "user_id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "item_key" TEXT NOT NULL,
    "exercise_id" TEXT NOT NULL,
    "state" INTEGER NOT NULL,
    "due" DATETIME NOT NULL,
    "stability" REAL NOT NULL,
    "stability_fast" REAL NOT NULL,
    "difficulty" REAL NOT NULL,
    "scheduled_days" REAL NOT NULL,
    "learning_step" INTEGER NOT NULL,
    "reps" INTEGER NOT NULL DEFAULT 0,
    "lapses" INTEGER NOT NULL DEFAULT 0,
    "last_review" DATETIME,
    "correct_count" INTEGER NOT NULL DEFAULT 0,
    "wrong_count" INTEGER NOT NULL DEFAULT 0,
    "streak" INTEGER NOT NULL DEFAULT 0,
    "last_answered_at" DATETIME NOT NULL,

    PRIMARY KEY ("user_id", "dataset_id", "item_key", "exercise_id"),
    CONSTRAINT "card_state_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "study_session" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "pack_id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "started_at" DATETIME NOT NULL,
    "finished_at" DATETIME NOT NULL,
    "locale" TEXT NOT NULL,
    "content_version" INTEGER NOT NULL,
    "utc_offset" INTEGER NOT NULL,
    "item_count" INTEGER NOT NULL,
    "correct_count" INTEGER NOT NULL,
    "duration_ms" INTEGER NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "study_session_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "review" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "session_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "dataset_id" TEXT NOT NULL,
    "item_key" TEXT NOT NULL,
    "exercise_id" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "correct" BOOLEAN NOT NULL,
    "rating" INTEGER NOT NULL,
    "affects_schedule" BOOLEAN NOT NULL,
    "given_key" TEXT,
    "duration_ms" INTEGER NOT NULL,
    "answered_at" DATETIME NOT NULL,
    CONSTRAINT "review_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "study_session" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "review_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "daily_stat" (
    "user_id" TEXT NOT NULL,
    "date" TEXT NOT NULL,
    "reviews" INTEGER NOT NULL,
    "correct" INTEGER NOT NULL,
    "new_cards" INTEGER NOT NULL,
    "duration_ms" INTEGER NOT NULL,

    PRIMARY KEY ("user_id", "date"),
    CONSTRAINT "daily_stat_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "user" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "card_state_user_id_dataset_id_due_idx" ON "card_state"("user_id", "dataset_id", "due");

-- CreateIndex
CREATE INDEX "study_session_user_id_finished_at_idx" ON "study_session"("user_id", "finished_at");

-- CreateIndex
CREATE INDEX "review_user_id_dataset_id_item_key_exercise_id_answered_at_idx" ON "review"("user_id", "dataset_id", "item_key", "exercise_id", "answered_at");

-- CreateIndex
CREATE INDEX "review_user_id_dataset_id_item_key_given_key_idx" ON "review"("user_id", "dataset_id", "item_key", "given_key");

-- CreateIndex
CREATE INDEX "review_session_id_idx" ON "review"("session_id");

