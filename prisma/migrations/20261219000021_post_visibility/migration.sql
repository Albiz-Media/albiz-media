-- Who can see a feed post: 'public' (everyone) or 'circle' (verified Circle members and admins;
-- the author always sees their own). Additive with a default, so every existing post stays
-- public and an older app version keeps working.
ALTER TABLE "Post" ADD COLUMN "visibility" TEXT NOT NULL DEFAULT 'public';
