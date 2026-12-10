-- Safety copy of stored post counters before they are replaced by real counts.
-- Additive; nothing existing is changed.
CREATE TABLE IF NOT EXISTS "PostCountBackup" (
  "postId"        INTEGER      NOT NULL,
  "likes"         TEXT         NOT NULL,
  "likesCount"    INTEGER      NOT NULL,
  "comments"      TEXT         NOT NULL,
  "commentsCount" INTEGER      NOT NULL,
  "shares"        TEXT         NOT NULL,
  "sharesCount"   INTEGER      NOT NULL,
  "backedUpAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PostCountBackup_pkey" PRIMARY KEY ("postId")
);
