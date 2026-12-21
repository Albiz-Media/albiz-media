-- Reports about a whole account (fake, impersonating, spam, ...). Additive: a new table, nothing existing changes.
CREATE TABLE "user_reports" (
  "id" SERIAL NOT NULL,
  "reportedUserId" INTEGER NOT NULL,
  "reporterId" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "description" TEXT,
  "status" "ContentReportStatus" NOT NULL DEFAULT 'PENDING',
  "resolvedBy" INTEGER,
  "resolvedAt" TIMESTAMP(3),
  "resolution" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "user_reports_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "user_reports_reportedUserId_reporterId_key" ON "user_reports"("reportedUserId", "reporterId");
CREATE INDEX "user_reports_status_updatedAt_idx" ON "user_reports"("status", "updatedAt");
CREATE INDEX "user_reports_reporterId_idx" ON "user_reports"("reporterId");
ALTER TABLE "user_reports" ADD CONSTRAINT "user_reports_reportedUserId_fkey" FOREIGN KEY ("reportedUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_reports" ADD CONSTRAINT "user_reports_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "user_reports" ADD CONSTRAINT "user_reports_resolvedBy_fkey" FOREIGN KEY ("resolvedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
