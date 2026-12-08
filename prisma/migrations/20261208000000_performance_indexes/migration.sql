-- Indexes only: no table, column or data changes.

-- "Newest posts" for the feed; written to match ORDER BY "createdAt" DESC NULLS LAST, id DESC
CREATE INDEX IF NOT EXISTS "Post_createdAt_id_idx" ON "Post"("createdAt" DESC NULLS LAST, "id" DESC);

-- Filtering by section and by assigned editor
CREATE INDEX IF NOT EXISTS "Post_sectionId_idx" ON "Post"("sectionId");
CREATE INDEX IF NOT EXISTS "Post_assignedEditorId_idx" ON "Post"("assignedEditorId");

-- Loading one social conversation
CREATE INDEX IF NOT EXISTS "SocialMessage_threadId_idx" ON "SocialMessage"("threadId");

-- Removing a post's or story's notifications
CREATE INDEX IF NOT EXISTS "Notification_postId_idx" ON "Notification"("postId");
