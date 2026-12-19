-- CreateIndex
CREATE INDEX "review_user_id_correct_answered_at_idx" ON "review"("user_id", "correct", "answered_at");

