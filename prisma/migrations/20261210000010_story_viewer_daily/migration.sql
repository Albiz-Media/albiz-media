-- D12 / Q3: keep daily viewer->author story signals when expired stories are cleaned up. Additive.
CREATE TABLE IF NOT EXISTS "StoryViewerDaily" (
  "viewerId" INTEGER NOT NULL,
  "authorId" INTEGER NOT NULL,
  "day" DATE NOT NULL,
  "views" INTEGER NOT NULL DEFAULT 0,
  "likes" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("viewerId","authorId","day")
);
CREATE INDEX IF NOT EXISTS "StoryViewerDaily_authorId_day_idx" ON "StoryViewerDaily"("authorId","day");
