-- FeedSession: ranked feed snapshots (additive; nothing existing is changed).
CREATE TABLE IF NOT EXISTS "FeedSession" (
  "id"            UUID         NOT NULL DEFAULT gen_random_uuid(),
  "userId"        INTEGER      NOT NULL,
  "chainId"       UUID         NOT NULL,
  "seq"           SMALLINT     NOT NULL,
  "mode"          TEXT         NOT NULL,
  "surface"       TEXT         NOT NULL,
  "algoVersion"   TEXT         NOT NULL,
  "configVersion" TEXT         NOT NULL,
  "variant"       TEXT,
  "itemIds"       INTEGER[],
  "log"           JSONB        NOT NULL DEFAULT '{}',
  "requestKey"    TEXT,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt"     TIMESTAMP(3) NOT NULL,
  CONSTRAINT "FeedSession_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FeedSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "FeedSession_chainId_seq_key"
  ON "FeedSession"("chainId", "seq");
CREATE UNIQUE INDEX IF NOT EXISTS "FeedSession_userId_mode_surface_requestKey_key"
  ON "FeedSession"("userId", "mode", "surface", "requestKey");
CREATE INDEX IF NOT EXISTS "FeedSession_userId_createdAt_idx"
  ON "FeedSession"("userId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "FeedSession_createdAt_idx"
  ON "FeedSession"("createdAt");
