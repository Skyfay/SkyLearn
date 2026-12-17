-- CreateTable
CREATE TABLE "instance_legal_link" (
    "kind" TEXT NOT NULL PRIMARY KEY,
    "url" TEXT NOT NULL,
    "updated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT
);

