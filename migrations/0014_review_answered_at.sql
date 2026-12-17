-- CreateIndex
CREATE INDEX "review_user_id_answered_at_idx" ON "review"("user_id", "answered_at");

