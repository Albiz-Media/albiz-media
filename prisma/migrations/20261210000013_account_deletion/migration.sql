-- Account deletion with a 30 day wait.
ALTER TABLE "User" ADD COLUMN "deletionScheduledAt" TIMESTAMP(3);
ALTER TABLE "User" ADD COLUMN "deletedAt" TIMESTAMP(3);

CREATE INDEX "User_deletionScheduledAt_idx" ON "User"("deletionScheduledAt");
