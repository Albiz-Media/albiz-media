-- Explore and search: "contains" matching on story titles, post text and people's names must stay
-- fast as the data grows. Trigram indexes serve ILIKE '%text%'. Additive: nothing existing changes.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "Post_title_trgm_idx" ON "Post" USING gin ("title" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "Post_content_trgm_idx" ON "Post" USING gin ("content" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "User_name_trgm_idx" ON "User" USING gin ("name" gin_trgm_ops);
CREATE INDEX IF NOT EXISTS "User_handle_trgm_idx" ON "User" USING gin ("handle" gin_trgm_ops);
