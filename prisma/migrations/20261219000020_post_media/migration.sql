-- Several photos or videos per feed post, in order. Additive: Post.image stays and keeps the
-- first item (the cover), so every screen and app version that reads Post.image still works.
CREATE TABLE "PostMedia" (
  "id" SERIAL NOT NULL,
  "postId" INTEGER NOT NULL,
  "url" TEXT NOT NULL,
  "kind" TEXT NOT NULL DEFAULT 'image',
  "position" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PostMedia_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "PostMedia_postId_position_key" ON "PostMedia"("postId", "position");
ALTER TABLE "PostMedia" ADD CONSTRAINT "PostMedia_postId_fkey" FOREIGN KEY ("postId") REFERENCES "Post"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Existing feed posts with an image get it as their single media item, so the list is
-- complete for old posts too.
INSERT INTO "PostMedia" ("postId", "url", "kind", "position")
SELECT id, image,
       CASE WHEN image ~* '\.(mp4|mov|webm|m4v|ogg)(\?|$)' THEN 'video' ELSE 'image' END,
       0
FROM "Post"
WHERE type = 'POST' AND image IS NOT NULL AND image <> '';
