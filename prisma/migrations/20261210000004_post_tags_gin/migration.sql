CREATE INDEX CONCURRENTLY IF NOT EXISTS "Post_tags_lower_gin" ON "Post" USING GIN (lower_text_array("tags"));
