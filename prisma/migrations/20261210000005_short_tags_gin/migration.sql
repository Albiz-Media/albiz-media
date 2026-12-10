CREATE INDEX CONCURRENTLY IF NOT EXISTS "Short_tags_lower_gin" ON "Short" USING GIN (lower_text_array("tags"));
