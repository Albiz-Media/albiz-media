-- Safety copy of stored follower/following numbers before they are replaced by
-- real counts. Additive; nothing existing is changed.
CREATE TABLE IF NOT EXISTS "UserCountBackup" (
  "userId"            INTEGER      NOT NULL,
  "followers"         TEXT         NOT NULL,
  "followersCount"    INTEGER      NOT NULL,
  "followingCount"    TEXT         NOT NULL,
  "followingCountInt" INTEGER      NOT NULL,
  "backedUpAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "UserCountBackup_pkey" PRIMARY KEY ("userId")
);
