-- CreateTable
CREATE TABLE "instance_page" (
    "kind" TEXT NOT NULL,
    "locale" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,

    PRIMARY KEY ("kind", "locale")
);

