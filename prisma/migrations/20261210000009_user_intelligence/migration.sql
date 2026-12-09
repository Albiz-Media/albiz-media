-- Phase 6.1: derived user-intelligence tables. Additive only; both can be truncated at any time.
CREATE TABLE IF NOT EXISTS "UserAffinity" (
  "userId" INTEGER NOT NULL,
  "kind" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "shortScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "longScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "negScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "evidence" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("userId","kind","key"),
  CONSTRAINT "UserAffinity_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "UserAffinity_userId_kind_shortScore_idx" ON "UserAffinity"("userId","kind","shortScore");
CREATE TABLE IF NOT EXISTS "ContentStats" (
  "contentType" TEXT NOT NULL,
  "contentId" INTEGER NOT NULL,
  "impressions" INTEGER NOT NULL DEFAULT 0,
  "likes" INTEGER NOT NULL DEFAULT 0,
  "comments" INTEGER NOT NULL DEFAULT 0,
  "shares" INTEGER NOT NULL DEFAULT 0,
  "saves" INTEGER NOT NULL DEFAULT 0,
  "completions" INTEGER NOT NULL DEFAULT 0,
  "skips" INTEGER NOT NULL DEFAULT 0,
  "watchPctSum" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "watchCount" INTEGER NOT NULL DEFAULT 0,
  "negatives" INTEGER NOT NULL DEFAULT 0,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY ("contentType","contentId")
);
