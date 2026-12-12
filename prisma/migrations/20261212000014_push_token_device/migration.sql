-- Push tokens know which device and which sign-in they belong to.
-- Old rows become web tokens with no sign-in; nothing is deleted.
ALTER TABLE "PushToken" ADD COLUMN "platform" TEXT NOT NULL DEFAULT 'web';
ALTER TABLE "PushToken" ADD COLUMN "installationId" TEXT;
ALTER TABLE "PushToken" ADD COLUMN "appVersion" TEXT;
ALTER TABLE "PushToken" ADD COLUMN "sessionId" TEXT;
ALTER TABLE "PushToken" ADD COLUMN "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

CREATE INDEX "PushToken_sessionId_idx" ON "PushToken"("sessionId");
CREATE INDEX "PushToken_userId_installationId_idx" ON "PushToken"("userId", "installationId");
CREATE INDEX "PushToken_lastSeenAt_idx" ON "PushToken"("lastSeenAt");

ALTER TABLE "PushToken" ADD CONSTRAINT "PushToken_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "UserSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
