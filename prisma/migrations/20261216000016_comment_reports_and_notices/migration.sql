-- Comments in the app: a report can name one comment, and a comment notification can name the
-- comment it is about. Additive: every existing row keeps its data (commentId stays NULL).
ALTER TABLE "Notification" ADD COLUMN "commentId" INTEGER;

ALTER TABLE "content_reports" ADD COLUMN "commentId" INTEGER;
ALTER TABLE "content_reports" ADD CONSTRAINT "content_reports_commentId_fkey"
  FOREIGN KEY ("commentId") REFERENCES "PostComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "content_reports_commentId_idx" ON "content_reports"("commentId");

-- One report per person per post stays; a comment report is a different key.
DROP INDEX "content_reports_postId_reporterId_key";
CREATE UNIQUE INDEX "content_reports_postId_reporterId_commentId_key" ON "content_reports"("postId", "reporterId", "commentId");
