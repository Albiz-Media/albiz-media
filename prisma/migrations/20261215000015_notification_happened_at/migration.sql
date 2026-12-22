-- When a notification last happened. "time" is text and some rows hold only "5:57 PM", without a day.
-- Old rows stay NULL (nothing is rewritten); new rows are filled in by the database.
ALTER TABLE "Notification" ADD COLUMN "happenedAt" TIMESTAMP(3);
ALTER TABLE "Notification" ALTER COLUMN "happenedAt" SET DEFAULT CURRENT_TIMESTAMP;
