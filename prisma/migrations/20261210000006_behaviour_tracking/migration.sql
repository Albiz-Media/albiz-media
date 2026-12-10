-- Phase 4.1: behaviour tracking. Additive only.
ALTER TABLE "PostEngagement" ADD COLUMN IF NOT EXISTS "eventId" TEXT, ADD COLUMN IF NOT EXISTS "feedSessionId" TEXT, ADD COLUMN IF NOT EXISTS "surface" TEXT;
ALTER TABLE "ShortWatchEvent" ADD COLUMN IF NOT EXISTS "playbackId" TEXT, ADD COLUMN IF NOT EXISTS "feedSessionId" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "PostEngagement_eventId_key" ON "PostEngagement"("eventId");
CREATE UNIQUE INDEX IF NOT EXISTS "ShortWatchEvent_playbackId_key" ON "ShortWatchEvent"("playbackId");

CREATE TABLE IF NOT EXISTS "UserRecPrefs" (
  "userId" INTEGER PRIMARY KEY,
  "personalizationEnabled" BOOLEAN NOT NULL DEFAULT true,
  "resetAt" TIMESTAMP(3),
  CONSTRAINT "UserRecPrefs_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE IF NOT EXISTS "UserActivityEvent" (
  "id" SERIAL PRIMARY KEY,
  "userId" INTEGER NOT NULL,
  "type" TEXT NOT NULL,
  "targetUserId" INTEGER,
  "targetType" TEXT,
  "targetId" INTEGER,
  "query" VARCHAR(100),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserActivityEvent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "UserActivityEvent_userId_createdAt_idx" ON "UserActivityEvent"("userId","createdAt");
CREATE TABLE IF NOT EXISTS "UserPreferenceOverride" (
  "userId" INTEGER NOT NULL,
  "kind" TEXT NOT NULL,
  "key" TEXT NOT NULL,
  "direction" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3),
  PRIMARY KEY ("userId","kind","key"),
  CONSTRAINT "UserPreferenceOverride_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE TABLE IF NOT EXISTS "UserEventDailyCount" (
  "userId" INTEGER NOT NULL,
  "day" DATE NOT NULL,
  "kind" TEXT NOT NULL,
  "n" INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY ("userId","day","kind"),
  CONSTRAINT "UserEventDailyCount_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
