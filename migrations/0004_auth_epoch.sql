-- AlterTable
ALTER TABLE "user" ADD COLUMN "auth_epoch" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "session" ADD COLUMN "auth_epoch" INTEGER NOT NULL DEFAULT 0;
