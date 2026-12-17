-- Data only: an instance whose accounts were created before the first account became admin
-- automatically gets one now. The oldest finished, unbanned account takes the role, and only
-- while no account has it yet.
UPDATE "user" SET "role" = 'admin'
WHERE "id" = (
    SELECT "id" FROM "user"
    WHERE "onboarding_completed" = true AND ("banned" IS NULL OR "banned" = false)
    ORDER BY "created_at" ASC
    LIMIT 1
  )
  AND NOT EXISTS (SELECT 1 FROM "user" WHERE "role" = 'admin');
